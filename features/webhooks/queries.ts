import "server-only";
import { cache } from "react";
import type {
  WebhookProjectRef,
  WebhookScopeView,
  WebhooksView,
} from "@/features/webhooks/types";
import { db } from "@/lib/db";
import { accessFor, currentUserId } from "@/lib/permissions";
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

    const [rows, choice, allProjects] = await Promise.all([
      db.webhook.findMany({
        where: { workspaceId },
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
        creatorName: fullName(row.createdBy),
        scope: scopeView(row),
      })),
      projects: visible,
      mayPickAll: choice.mayPickAll,
    };
  },
);
