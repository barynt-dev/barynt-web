"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { parseWebhookInput } from "@/features/webhooks/input";
import type { WebhookCreateError } from "@/features/webhooks/url";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/permissions";
import type { WebhookEvent } from "@/lib/webhooks/events";
import {
  type ProjectPick,
  projectChoice,
  resolvePick,
} from "@/lib/webhooks/scope";

// These are the workspace's webhooks. A personal one (`ownerId` set,
// BARY-266) belongs to its owner: an admin can only block it
// (`setPersonalWebhookSuspended` in `./personal-actions.ts`), so every lookup
// here leaves it out.
//
// `createWebhook` is wired to a form and returns `{error}` for validation
// (bad URL, no events) — same convention as `inviteWorkspaceMember`.
// `setWebhookEnabled`/`deleteWebhook` are row actions and throw on failure,
// same convention as `setMemberRole`/`removeMember`
// (`features/workspaces/actions.ts`) — `requirePermission` throwing
// `PermissionError` is exactly that failure mode, nothing further to add.

export async function createWebhook(
  workspaceId: string,
  input: { url: string; events: WebhookEvent[]; projects: ProjectPick },
): Promise<{ ok: true; secret: string; id: string } | WebhookCreateError> {
  const userId = await requirePermission("webhook.manage", { workspaceId });

  const parsed = await parseWebhookInput(input);
  if ("error" in parsed) return parsed;
  const { url, events } = parsed;

  // Only projects the author sees themselves (BARY-265): a webhook mustn't
  // become a way to read a private project from outside.
  const scope = resolvePick(
    input.projects,
    await projectChoice(userId, workspaceId),
  );
  if ("error" in scope) return scope;

  // 32 bytes from the OS's random number generator, same as API keys
  // (`lib/api-auth.ts`) and invitation tokens (`lib/invitations.ts`) — but
  // this one stays in the clear (`prisma/schema.prisma`'s comment on
  // `Webhook.secret` explains why: it has to be read back to sign every
  // delivery, not just compared against).
  const secret = randomBytes(32).toString("base64url");

  const webhook = await db.webhook.create({
    data: {
      workspaceId,
      url,
      secret,
      events,
      createdById: userId,
      allProjects: scope.allProjects,
      projects: {
        create: scope.projectIds.map((projectId) => ({ projectId })),
      },
    },
    select: { id: true },
  });

  revalidatePath("/", "layout");
  return { ok: true, secret, id: webhook.id };
}

export async function setWebhookEnabled(
  id: string,
  enabled: boolean,
): Promise<void> {
  const webhook = await db.webhook.findFirst({
    where: { id, ownerId: null },
    select: { workspaceId: true },
  });
  if (!webhook) return;
  await requirePermission("webhook.manage", {
    workspaceId: webhook.workspaceId,
  });

  await db.webhook.update({ where: { id }, data: { enabled } });
  revalidatePath("/", "layout");
}

export async function deleteWebhook(id: string): Promise<void> {
  const webhook = await db.webhook.findFirst({
    where: { id, ownerId: null },
    select: { workspaceId: true },
  });
  if (!webhook) return;
  await requirePermission("webhook.manage", {
    workspaceId: webhook.workspaceId,
  });

  await db.webhook.delete({ where: { id } });
  revalidatePath("/", "layout");
}

/**
 * Changes which projects a webhook gets events from (BARY-265). Same rules
 * as at creation; projects already picked that the author can't see stay —
 * they can't see them to take them off. Wired to a dialog, so it returns
 * `{error}` like `createWebhook`.
 */
export async function setWebhookProjects(
  id: string,
  projects: ProjectPick,
): Promise<{ ok: true } | { error: string }> {
  const webhook = await db.webhook.findFirst({
    where: { id, ownerId: null },
    select: { workspaceId: true },
  });
  if (!webhook) return { error: "Webhook not found." };
  const userId = await requirePermission("webhook.manage", {
    workspaceId: webhook.workspaceId,
  });
  const choice = await projectChoice(userId, webhook.workspaceId);

  const result = await db.$transaction(async (tx) => {
    // One edit at a time per webhook: two at once could otherwise both
    // delete before either inserts and leave the union of both picks. The
    // current selection is read only after the lock, so projects kept
    // because this person can't see them are the ones stored right now.
    await tx.$executeRaw`SELECT 1 FROM "Webhook" WHERE id = ${id} FOR UPDATE`;
    const locked = await tx.webhook.findFirst({
      where: { id, ownerId: null },
      select: { allProjects: true },
    });
    if (!locked) return { error: "Webhook not found." };
    // "All projects" has no rows: every project of the workspace counts as
    // picked, so the ones this person can't see stay in.
    const current = locked.allProjects
      ? await tx.project.findMany({
          where: { workspaceId: webhook.workspaceId },
          select: { id: true },
        })
      : (
          await tx.webhookProject.findMany({
            where: { webhookId: id },
            select: { projectId: true },
          })
        ).map((p) => ({ id: p.projectId }));
    const scope = resolvePick(
      projects,
      choice,
      current.map((p) => p.id),
    );
    if ("error" in scope) return scope;
    await tx.webhookProject.deleteMany({ where: { webhookId: id } });
    await tx.webhookProject.createMany({
      data: scope.projectIds.map((projectId) => ({ webhookId: id, projectId })),
    });
    await tx.webhook.update({
      where: { id },
      // Picked by hand now: whatever it was before BARY-265 doesn't apply.
      data: { allProjects: scope.allProjects, legacyScope: false },
    });
    return null;
  });
  if (result) return result;

  revalidatePath("/", "layout");
  return { ok: true };
}
