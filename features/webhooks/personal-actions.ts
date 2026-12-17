"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { parseWebhookInput } from "@/features/webhooks/input";
import {
  WEBHOOK_URL_MESSAGES,
  type WebhookCreateError,
} from "@/features/webhooks/url";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import {
  currentUserId,
  PermissionError,
  requirePermission,
} from "@/lib/permissions";
import { fullName } from "@/lib/utils/string";
import {
  literalPrivateHost,
  privateNetworksAllowed,
} from "@/lib/webhooks/destination";
import type { WebhookEvent } from "@/lib/webhooks/events";

/** How many personal webhooks one person may have per workspace: every one
 *  is a request on every matching event. */
const MAX_PER_OWNER = 10;

// ─── Personal webhooks (BARY-266) ────────────────────────────────────────────
//
// Your own webhooks, under Account → Developer. They deliver what you see
// yourself (`lib/webhooks/deliver.ts`), so creating one needs no more than
// `webhook.personal` in the workspace. Everything else is the owner's —
// except blocking: a workspace admin (`webhook.manage`) may block one, without
// ever seeing its address or secret.
//
// Same conventions as `./actions.ts`: the create form returns `{error}`, the
// row actions throw.

export async function createPersonalWebhook(
  workspaceId: string,
  input: { url: string; events: WebhookEvent[]; onlyMine: boolean },
): Promise<{ ok: true; secret: string; id: string } | WebhookCreateError> {
  const userId = await requirePermission("webhook.personal", { workspaceId });

  const parsed = parseWebhookInput(input);
  if ("error" in parsed) return parsed;
  if (typeof input.onlyMine !== "boolean") return { error: "Invalid filter." };

  // What's clearly private is refused right away; a host name that resolves
  // to a private address is caught at delivery (`lib/webhooks/destination`).
  if (!privateNetworksAllowed() && literalPrivateHost(new URL(parsed.url)))
    return { error: WEBHOOK_URL_MESSAGES.private, urlProblem: "private" };

  // Same kind of secret as a workspace webhook (`createWebhook`).
  const secret = randomBytes(32).toString("base64url");
  const webhook = await db.$transaction(async (tx) => {
    // One creation at a time per person and workspace, so two at once
    // can't both pass the count and go past the limit.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`personal-webhook:${workspaceId}:${userId}`}))`;
    const count = await tx.webhook.count({
      where: { workspaceId, ownerId: userId },
    });
    if (count >= MAX_PER_OWNER) return null;
    return tx.webhook.create({
      data: {
        workspaceId,
        url: parsed.url,
        secret,
        events: parsed.events,
        createdById: userId,
        ownerId: userId,
        onlyMine: input.onlyMine,
      },
      select: { id: true, owner: { select: ownerName } },
    });
  });
  if (!webhook)
    return {
      error: `You can have at most ${MAX_PER_OWNER} personal webhooks here.`,
    };

  await recordAudit({
    action: "webhook.personal.created",
    actorId: userId,
    target: {
      type: "webhook",
      id: webhook.id,
      label: nameOf(webhook.owner),
    },
    workspaceId,
  });

  revalidatePath("/", "layout");
  return { ok: true, secret, id: webhook.id };
}

/** Turns your own webhook on or off. A blocked one stays off until an admin
 *  frees it. */
export async function setPersonalWebhookEnabled(
  id: string,
  enabled: boolean,
): Promise<void> {
  const hook = await ownHook(id);
  if (enabled && hook.suspended) throw new PermissionError("webhook.manage");
  if (enabled)
    await requirePermission("webhook.personal", {
      workspaceId: hook.workspaceId,
    });
  await db.webhook.update({ where: { id }, data: { enabled } });
  revalidatePath("/", "layout");
}

/** "Only mine" on or off: only events about issues that concern you.
 *  Widening it to everything takes `webhook.personal`; narrowing doesn't. */
export async function setPersonalWebhookOnlyMine(
  id: string,
  onlyMine: boolean,
): Promise<void> {
  // A Server Function's arguments come straight off the wire.
  if (typeof onlyMine !== "boolean") throw new Error("Invalid filter.");
  const hook = await ownHook(id);
  if (!onlyMine)
    await requirePermission("webhook.personal", {
      workspaceId: hook.workspaceId,
    });
  await db.webhook.update({ where: { id }, data: { onlyMine } });
  revalidatePath("/", "layout");
}

/** Deletes your own webhook — always yours to do, even without
 *  `webhook.personal` any more or while it's blocked. */
export async function deletePersonalWebhook(id: string): Promise<void> {
  const hook = await ownHook(id);
  await db.webhook.delete({ where: { id } });
  await recordAudit({
    action: "webhook.personal.deleted",
    actorId: hook.ownerId,
    target: { type: "webhook", id, label: hook.ownerLabel },
    workspaceId: hook.workspaceId,
  });
  revalidatePath("/", "layout");
}

/**
 * Blocks or frees someone's personal webhook — for a workspace admin, from
 * the workspace's webhook list. A blocked webhook delivers nothing and its
 * owner can't turn it back on; they can still delete it.
 */
export async function setPersonalWebhookSuspended(
  id: string,
  suspended: boolean,
): Promise<void> {
  const hook = await db.webhook.findFirst({
    where: { id, ownerId: { not: null } },
    select: { workspaceId: true, owner: { select: ownerName } },
  });
  if (!hook) return;
  const actorId = await requirePermission("webhook.manage", {
    workspaceId: hook.workspaceId,
  });

  await db.webhook.update({ where: { id }, data: { suspended } });
  await recordAudit({
    action: suspended ? "webhook.suspended" : "webhook.unsuspended",
    actorId,
    target: { type: "webhook", id, label: nameOf(hook.owner) },
    workspaceId: hook.workspaceId,
  });
  revalidatePath("/", "layout");
}

const ownerName = { firstName: true, lastName: true } as const;

/** The owner as the audit log names them — never the address. */
function nameOf(owner: { firstName: string; lastName: string } | null) {
  return owner ? fullName(owner) : "";
}

/** The caller's own personal webhook, or a `PermissionError` — someone
 *  else's is unreachable, as if it didn't exist. */
async function ownHook(id: string) {
  const userId = await currentUserId();
  if (!userId) throw new PermissionError("auth.required");
  const hook = await db.webhook.findFirst({
    where: { id, ownerId: userId },
    select: {
      workspaceId: true,
      suspended: true,
      owner: { select: ownerName },
    },
  });
  if (!hook) throw new PermissionError("webhook.personal");
  return {
    ...hook,
    ownerId: userId,
    ownerLabel: nameOf(hook.owner),
  };
}
