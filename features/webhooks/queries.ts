import "server-only";
import { cache } from "react";
import type {
  PersonalWebhookSummary,
  PersonalWebhooksView,
  WebhookProjectRef,
  WebhookScopeView,
  WebhooksView,
} from "@/features/webhooks/types";
import { db } from "@/lib/db";
import {
  accessFor,
  can,
  canEnterWorkspace,
  currentUserId,
} from "@/lib/permissions";
import { fullName } from "@/lib/utils/string";
import type { WebhookEvent } from "@/lib/webhooks/events";
import { projectChoice } from "@/lib/webhooks/scope";

/** A workspace's webhooks — `null` means the caller can't manage them
 *  (mirrors `getPendingWorkspaceInvitationsView`'s shape: entry to the
 *  workspace isn't enough, `webhook.manage` specifically is required). */
export const getWorkspaceWebhooks = cache(
  async (workspaceId: string): Promise<WebhooksView | null> => {
    const actorId = await currentUserId();
    const access = await accessFor(actorId, { workspaceId });
    if (!access.has("webhook.manage") || !actorId) return null;

    const [rows, choice, allProjects, personal] = await Promise.all([
      db.webhook.findMany({
        where: { workspaceId, ownerId: null },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          url: true,
          events: true,
          enabled: true,
          createdAt: true,
          lastDeliveryAt: true,
          lastDeliveryStatus: true,
          lastDeliveryError: true,
          allProjects: true,
          legacyScope: true,
          projects: { select: { projectId: true } },
          createdBy: { select: { firstName: true, lastName: true } },
        },
      }),
      projectChoice(actorId, workspaceId),
      db.project.findMany({
        where: { workspaceId },
        select: { id: true, name: true, color: true },
        orderBy: { name: "asc" },
      }),
      personalSummaries(workspaceId),
    ]);

    // Only the names the viewer may see; a private project they aren't in
    // stays a number.
    const visible: WebhookProjectRef[] = allProjects.filter((p) =>
      choice.visible.has(p.id),
    );
    const byId = new Map(visible.map((p) => [p.id, p]));

    const scopeView = (row: (typeof rows)[number]): WebhookScopeView => {
      if (row.legacyScope) return { kind: "legacy" };
      if (row.allProjects) return { kind: "all" };
      const projects: WebhookProjectRef[] = [];
      let hidden = 0;
      for (const { projectId } of row.projects) {
        const project = byId.get(projectId);
        if (project) projects.push(project);
        else hidden++;
      }
      projects.sort((a, b) => a.name.localeCompare(b.name));
      return { kind: "some", projects, hidden };
    };

    return {
      webhooks: rows.map((row) => ({
        id: row.id,
        url: row.url,
        events: row.events as WebhookEvent[],
        enabled: row.enabled,
        createdAt: row.createdAt,
        lastDeliveryAt: row.lastDeliveryAt,
        lastDeliveryStatus: row.lastDeliveryStatus,
        lastDeliveryError: row.lastDeliveryError,
        creatorName: row.createdBy ? fullName(row.createdBy) : "",
        scope: scopeView(row),
      })),
      projects: visible,
      mayPickAll: choice.mayPickAll,
      personal,
    };
  },
);

/** The members' personal webhooks for the admin's list (BARY-266) — whose
 *  they are and how they're doing, never where they send. */
async function personalSummaries(
  workspaceId: string,
): Promise<PersonalWebhookSummary[]> {
  const rows = await db.webhook.findMany({
    where: { workspaceId, ownerId: { not: null } },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      ownerId: true,
      events: true,
      onlyMine: true,
      enabled: true,
      suspended: true,
      lastDeliveryAt: true,
      lastDeliveryStatus: true,
      owner: { select: { firstName: true, lastName: true, color: true } },
    },
  });
  const owners = [...new Set(rows.map((r) => r.ownerId as string))];
  const state = new Map(
    await Promise.all(
      owners.map(
        async (id) =>
          [
            id,
            {
              enters: await canEnterWorkspace(id, workspaceId),
              allowed: await can(id, "webhook.personal", { workspaceId }),
            },
          ] as const,
      ),
    ),
  );
  return rows.map((row) => ({
    id: row.id,
    owner: {
      name: row.owner ? fullName(row.owner) : "",
      color: row.owner?.color ?? "",
    },
    ownerGone: !state.get(row.ownerId as string)?.enters,
    notAllowed: !state.get(row.ownerId as string)?.allowed,
    eventCount: row.events.length,
    onlyMine: row.onlyMine,
    enabled: row.enabled,
    suspended: row.suspended,
    lastDeliveryAt: row.lastDeliveryAt,
    lastDeliveryStatus: row.lastDeliveryStatus,
  }));
}

/** Your own webhooks in this workspace (Account → Developer, BARY-266).
 *  `null` = not signed in or not allowed into the workspace. */
export const getMyPersonalWebhooks = cache(
  async (workspaceId: string): Promise<PersonalWebhooksView | null> => {
    const userId = await currentUserId();
    if (!userId || !(await canEnterWorkspace(userId, workspaceId))) return null;

    const [access, workspace, rows] = await Promise.all([
      accessFor(userId, { workspaceId }),
      db.workspace.findUnique({
        where: { id: workspaceId },
        select: { name: true },
      }),
      db.webhook.findMany({
        where: { workspaceId, ownerId: userId },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          url: true,
          events: true,
          enabled: true,
          onlyMine: true,
          suspended: true,
          lastDeliveryAt: true,
          lastDeliveryStatus: true,
          lastDeliveryError: true,
        },
      }),
    ]);
    if (!workspace) return null;

    return {
      webhooks: rows.map((row) => ({
        ...row,
        events: row.events as WebhookEvent[],
      })),
      mayCreate: access.has("webhook.personal"),
      workspaceName: workspace.name,
    };
  },
);
