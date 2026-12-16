import "server-only";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { accessibleProjectIds, canEnterWorkspace } from "@/lib/permissions";

// ─── Which projects a webhook hears about (BARY-265) ─────────────────────────
//
// A workspace webhook belongs to the workspace, not to a person: it carries
// events from the projects picked for it — all of them, or a list. Whoever
// picks may only pick what they can see themselves, so a manager without
// reach into a private project can't route its events anywhere (the leak
// BARY-249 closed stays closed). Once picked, the webhook keeps working when
// that person leaves.
//
// Webhooks from before BARY-265 (`legacyScope`) still deliver with their
// creator's rights until `migrateLegacyScopes` moves them over at start-up.

/** The projects a webhook gets events from. */
export type WebhookScope =
  | { all: true }
  | { all: false; projects: ReadonlySet<string> };

export function scopeOf(hook: {
  allProjects: boolean;
  projects: { projectId: string }[];
}): WebhookScope {
  return hook.allProjects
    ? { all: true }
    : { all: false, projects: new Set(hook.projects.map((p) => p.projectId)) };
}

/**
 * Whether an event belongs in a webhook's scope. A workspace-wide event
 * (`projectId: null`, a shared view of the whole workspace) always does.
 */
export function inScope(scope: WebhookScope, projectId: string | null) {
  return projectId === null || scope.all || scope.projects.has(projectId);
}

// ─── Picking projects ────────────────────────────────────────────────────────

/** What a person may pick for a webhook: the projects they see, and
 *  whether "all projects" is theirs to give — only when they see every
 *  project of the workspace. */
export interface ProjectChoice {
  visible: Set<string>;
  mayPickAll: boolean;
}

export async function projectChoice(
  userId: string,
  workspaceId: string,
): Promise<ProjectChoice> {
  const [visible, all] = await Promise.all([
    accessibleProjectIds(userId, workspaceId),
    workspaceProjectIds(workspaceId),
  ]);
  return { visible, mayPickAll: seesEvery(visible, all) };
}

/** The ids of a workspace's projects. */
async function workspaceProjectIds(workspaceId: string): Promise<string[]> {
  const rows = await db.project.findMany({
    where: { workspaceId },
    select: { id: true },
  });
  return rows.map((r) => r.id);
}

/** Every one of the workspace's projects is in `visible` — by id, not by
 *  count, so a project deleted in between can't make up for a hidden one. */
function seesEvery(visible: ReadonlySet<string>, all: string[]): boolean {
  return all.every((id) => visible.has(id));
}

/** A pick from the dialog: every project, or these. */
export type ProjectPick = "all" | string[];

export type ResolvedPick =
  | { allProjects: true; projectIds: [] }
  | { allProjects: false; projectIds: string[] };

/**
 * Checks a pick against what its author may give, and resolves it to the
 * row's shape. `kept` are projects the webhook already has that the author
 * can't see: they can't take them off (they can't even see them in the
 * list), so they stay.
 */
export function resolvePick(
  pick: ProjectPick,
  choice: ProjectChoice,
  kept: string[] = [],
): ResolvedPick | { error: string } {
  if (pick === "all") {
    if (!choice.mayPickAll) {
      return {
        error: "Only someone who sees every project can pick all projects.",
      };
    }
    return { allProjects: true, projectIds: [] };
  }
  const picked = [...new Set(pick)];
  if (picked.some((id) => !choice.visible.has(id))) {
    return { error: "Pick only projects you can see." };
  }
  const projectIds = [
    ...new Set([...picked, ...kept.filter((id) => !choice.visible.has(id))]),
  ];
  if (projectIds.length === 0) return { error: "Select at least one project." };
  return { allProjects: false, projectIds };
}

// ─── Before BARY-265: the creator's rights (BARY-249) ────────────────────────

/** What a webhook's creator can see in its workspace right now. */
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

/** Whether an event may go to a legacy webhook whose creator sees `view`. */
export function mayReceive(
  view: CreatorView,
  projectId: string | null,
): boolean {
  if (!view.enters) return false;
  return projectId === null || view.projects.has(projectId);
}

export interface ScopeMigration {
  hook: { id: string; url: string; workspaceId: string };
  /** `all`: its creator saw every project; `some`: the ones they saw;
   *  `off`: they're gone, so it got none and was turned off. */
  outcome: "all" | "some" | "off";
  /** How many projects it no longer hears about (`some`). */
  hidden: number;
}

/**
 * Moves every webhook from before BARY-265 to a project selection: the
 * projects its creator sees today — "all projects" if that's every one —
 * so it delivers exactly what it did. A webhook whose creator is gone gets
 * none and is turned off. Each one that delivers less than everything is
 * noted in the audit log. Idempotent: a moved webhook isn't `legacyScope`
 * any more.
 */
async function migrateOne(hook: {
  id: string;
  url: string;
  workspaceId: string;
  createdById: string | null;
}): Promise<ScopeMigration | null> {
  const [view, all] = await Promise.all([
    hook.createdById
      ? creatorView(hook.createdById, hook.workspaceId)
      : { enters: false, projects: new Set<string>() },
    workspaceProjectIds(hook.workspaceId),
  ]);
  const outcome: ScopeMigration["outcome"] = !view.enters
    ? "off"
    : seesEvery(view.projects, all)
      ? "all"
      : "some";
  const kept = all.filter((id) => view.projects.has(id));
  const hidden = outcome === "some" ? all.length - kept.length : 0;

  const claimed = await db.$transaction(async (tx) => {
    // Claim the row: only while it's still legacy. Someone who picked its
    // projects by hand in the meantime, or another server that got there
    // first, wins — nothing is overwritten.
    const { count } = await tx.webhook.updateMany({
      where: { id: hook.id, legacyScope: true },
      data: {
        legacyScope: false,
        allProjects: outcome === "all",
        ...(outcome === "off" ? { enabled: false } : {}),
      },
    });
    if (count === 0) return false;
    await tx.webhookProject.deleteMany({ where: { webhookId: hook.id } });
    if (outcome === "some")
      await tx.webhookProject.createMany({
        data: kept.map((projectId) => ({ webhookId: hook.id, projectId })),
        skipDuplicates: true,
      });
    return true;
  });
  if (!claimed) return null;

  if (outcome !== "all") {
    await recordAudit({
      action: outcome === "off" ? "webhook.disabled" : "webhook.restricted",
      actorLabel: "Barynt",
      target: { type: "webhook", id: hook.id, label: hook.url },
      workspaceId: hook.workspaceId,
      meta: {
        createdById: hook.createdById,
        ...(outcome === "some" ? { hiddenProjects: hidden } : {}),
      },
    });
  }
  return { hook, outcome, hidden };
}

export async function migrateLegacyScopes(): Promise<ScopeMigration[]> {
  const hooks = await db.webhook.findMany({
    where: { legacyScope: true },
    select: { id: true, url: true, workspaceId: true, createdById: true },
    orderBy: { createdAt: "asc" },
  });
  const report: ScopeMigration[] = [];

  for (const hook of hooks) {
    try {
      const moved = await migrateOne(hook);
      if (moved) report.push(moved);
    } catch (error) {
      // One bad row mustn't keep the rest on their creator's rights.
      console.error("[webhooks] Not moved:", hook.id, error);
    }
  }
  return report;
}
