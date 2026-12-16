import "server-only";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { accessibleProjectIds, canEnterWorkspace } from "@/lib/permissions";

// ─── Whose eyes a webhook sees with (BARY-249) ───────────────────────────────
//
// A webhook belongs to the workspace, but it was set up by one person, and
// it may only ever carry what that person can read. Without this, a manager
// (who may create webhooks, but has no reach into private projects) got the
// titles, descriptions and comments of every project in the workspace.
//
// Checked at every delivery, not when the webhook is created: roles change,
// people leave, projects go private.

/** What the webhook's creator can see in its workspace right now. */
export interface CreatorView {
  /** Still in the workspace (and not deactivated). Without that, nothing. */
  enters: boolean;
  /** The projects whose events reach the webhook. */
  projects: Set<string>;
}

export async function creatorView(
  userId: string,
  workspaceId: string,
): Promise<CreatorView> {
  const enters = await canEnterWorkspace(userId, workspaceId);
  if (!enters) return { enters, projects: new Set() };
  return { enters, projects: await accessibleProjectIds(userId, workspaceId) };
}

/**
 * Whether an event may go to a webhook whose creator sees `view`. A
 * workspace-wide event (`projectId: null`, a shared view of the whole
 * workspace) needs entry to the workspace only.
 */
export function mayReceive(
  view: CreatorView,
  projectId: string | null,
): boolean {
  if (!view.enters) return false;
  return projectId === null || view.projects.has(projectId);
}

/**
 * How much of the workspace a webhook hears about: everything, all but
 * `hidden` projects, or nothing at all because its creator is gone.
 */
export type WebhookReach =
  | { kind: "all" }
  | { kind: "some"; hidden: number }
  | { kind: "none" };

export async function reachOf(hook: {
  workspaceId: string;
  createdById: string;
}): Promise<WebhookReach> {
  const [view, total] = await Promise.all([
    creatorView(hook.createdById, hook.workspaceId),
    db.project.count({ where: { workspaceId: hook.workspaceId } }),
  ]);
  if (!view.enters) return { kind: "none" };
  const hidden = total - view.projects.size;
  return hidden > 0 ? { kind: "some", hidden } : { kind: "all" };
}

export interface RestrictedHook {
  id: string;
  url: string;
  workspaceId: string;
  createdById: string;
}

/**
 * Writes `webhook.restricted` to the audit log — once per webhook, so an
 * admin learns that it delivers less than before without a line per
 * withheld event. Returns whether it wrote one.
 */
export async function noteRestricted(
  hook: RestrictedHook,
  reach: Exclude<WebhookReach, { kind: "all" }>,
): Promise<boolean> {
  const seen = await db.auditLog.findFirst({
    where: { action: "webhook.restricted", targetId: hook.id },
    select: { id: true },
  });
  if (seen) return false;
  await recordAudit({
    action: "webhook.restricted",
    actorLabel: "Barynt",
    target: { type: "webhook", id: hook.id, label: hook.url },
    workspaceId: hook.workspaceId,
    meta: {
      reach: reach.kind,
      ...(reach.kind === "some" ? { hiddenProjects: reach.hidden } : {}),
      createdById: hook.createdById,
    },
  });
  return true;
}

export interface ReachReport {
  hook: RestrictedHook & { enabled: boolean };
  reach: Exclude<WebhookReach, { kind: "all" }>;
}

/**
 * Every webhook of the instance that delivers less than it did before
 * BARY-249 — for `scripts/webhooks-audit.ts` and the check at start-up.
 * With `record`, each gets its `webhook.restricted` entry (once).
 */
export async function auditWebhookReach({
  record,
}: {
  record: boolean;
}): Promise<ReachReport[]> {
  const hooks = await db.webhook.findMany({
    select: {
      id: true,
      url: true,
      workspaceId: true,
      createdById: true,
      enabled: true,
    },
    orderBy: { createdAt: "asc" },
  });
  const report: ReachReport[] = [];
  for (const hook of hooks) {
    const reach = await reachOf(hook);
    if (reach.kind === "all") continue;
    report.push({ hook, reach });
    if (record) await noteRestricted(hook, reach);
  }
  return report;
}
