import "server-only";
import { createHmac } from "node:crypto";
import { db } from "@/lib/db";
import type { WebhookEvent } from "@/lib/webhooks/events";
import {
  type CreatorView,
  creatorView,
  inScope,
  mayReceive,
  scopeOf,
} from "@/lib/webhooks/scope";

/** Whether a project is in the webhook's scope — for the parts of a
 *  payload that point into other projects (an issue's parent, sub-issues,
 *  relations). */
export type ProjectVisibility = (projectId: string) => Promise<boolean>;

/**
 * An event's payload: the data itself, or a function that builds it for one
 * webhook's scope, when it can reach into projects beyond its own
 * (`getIssueUnchecked(id, canView)`).
 */
export type WebhookPayload =
  | { data: unknown }
  | { build: (canView: ProjectVisibility) => Promise<unknown> };

export interface WebhookEventInput {
  /** The project the event happened in; `null` for a workspace-wide one
   *  (a shared view of the whole workspace). */
  projectId: string | null;
  payload: WebhookPayload;
}

/**
 * Fires a webhook event at every enabled webhook of a workspace that's
 * subscribed to it and has the event's project in its scope (BARY-265; a
 * webhook from before that still goes by its creator's rights, BARY-249). Fire-and-forget from the caller's point of view — call this
 * without `await`, same as the `lastUsedAt` touch in `lib/api-auth.ts`.
 * Never throws.
 *
 * Single delivery attempt, no retry: that would need a durable queue,
 * which this app doesn't have. The outcome (status or error) lands on the
 * webhook row (`lastDeliveryAt/-Status/-Error`) for the settings UI to
 * show — a conscious simplification, not an oversight.
 */
export function fireWebhookEvent(
  workspaceId: string,
  event: WebhookEvent,
  input: WebhookEventInput,
): void {
  deliverWebhookEvent(workspaceId, event, input).catch(() => {});
}

/** The awaited version of `fireWebhookEvent` — same thing, but returns the
 *  promise instead of swallowing it. Real call sites want the fire-and-
 *  forget wrapper above; this one exists so tests can await completion. */
export async function deliverWebhookEvent(
  workspaceId: string,
  event: WebhookEvent,
  { projectId, payload }: WebhookEventInput,
): Promise<void> {
  const hooks = await db.webhook.findMany({
    where: { workspaceId, enabled: true, events: { has: event } },
    select: {
      id: true,
      url: true,
      secret: true,
      createdById: true,
      allProjects: true,
      legacyScope: true,
      projects: { select: { projectId: true } },
    },
  });
  if (hooks.length === 0) return;

  // Legacy webhooks look through their creator's eyes — one look per
  // creator, several webhooks are often set up by the same person.
  const views = new Map<string, Promise<CreatorView>>();
  const viewOf = (userId: string) => {
    let view = views.get(userId);
    if (!view) {
      view = creatorView(userId, workspaceId);
      views.set(userId, view);
    }
    return view;
  };

  // The workspace's projects: "all projects" means all of *this* workspace,
  // never an issue in another one that something here points to.
  let ownProjects: Promise<Set<string>> | undefined;
  const inWorkspace = async (projectId: string) => {
    ownProjects ??= db.project
      .findMany({ where: { workspaceId }, select: { id: true } })
      .then((rows) => new Set(rows.map((r) => r.id)));
    return (await ownProjects).has(projectId);
  };

  const timestamp = Date.now();
  await Promise.all(
    hooks.map(async (hook) => {
      let canView: ProjectVisibility;
      if (hook.legacyScope) {
        const view = await viewOf(hook.createdById);
        if (!mayReceive(view, projectId)) return;
        canView = async (id) => view.projects.has(id);
      } else {
        const scope = scopeOf(hook);
        if (!inScope(scope, projectId)) return;
        canView = async (id) => inScope(scope, id) && (await inWorkspace(id));
      }
      const data =
        "data" in payload ? payload.data : await payload.build(canView);
      if (data == null) return;
      const body = JSON.stringify({ event, timestamp, data });
      await deliverOne(hook, body);
    }),
  );
}

/** Hex, no `sha256=` prefix — same convention as Linear's `Linear-Signature`
 *  header, over `<timestamp>.<body>` rather than the body alone, so a
 *  captured signature can't be replayed against a different payload sent
 *  at a different time. */
export function signPayload(
  secret: string,
  timestamp: string,
  payload: string,
): string {
  return createHmac("sha256", secret)
    .update(`${timestamp}.${payload}`)
    .digest("hex");
}

async function deliverOne(
  hook: { id: string; url: string; secret: string },
  payload: string,
): Promise<void> {
  const timestamp = Date.now().toString();
  const signature = signPayload(hook.secret, timestamp, payload);

  try {
    const res = await fetch(hook.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-barynt-signature": signature,
        "x-barynt-timestamp": timestamp,
      },
      body: payload,
      // A redirect is reported (3xx), not followed: the webhook only ever
      // talks to the address it was set up with.
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
    });
    await db.webhook.update({
      where: { id: hook.id },
      data: {
        lastDeliveryAt: new Date(),
        lastDeliveryStatus: res.status,
        lastDeliveryError: null,
      },
    });
  } catch (err) {
    await db.webhook
      .update({
        where: { id: hook.id },
        data: {
          lastDeliveryAt: new Date(),
          lastDeliveryStatus: null,
          lastDeliveryError: errorText(err),
        },
      })
      .catch(() => {});
  }
}

/**
 * The error as the settings list shows it. Node's `fetch` only says "fetch
 * failed" and keeps the reason in `cause` (`ECONNREFUSED`, a certificate
 * error, …) — without it, the list couldn't say what went wrong.
 */
export function errorText(err: unknown): string {
  if (!(err instanceof Error)) return "Unknown error";
  const cause = err.cause;
  if (cause && typeof cause === "object") {
    const code = "code" in cause ? cause.code : undefined;
    const detail =
      typeof code === "string"
        ? code
        : cause instanceof Error
          ? cause.message
          : undefined;
    if (detail && !err.message.includes(detail))
      return `${err.message} (${detail})`;
  }
  return err.message;
}
