import "server-only";
import { cache } from "react";
import type { NotificationEvent } from "@/features/account/types";
import type {
  NotificationFilter,
  NotificationRow,
} from "@/features/notifications/types";
import { db } from "@/lib/db";
import { accessibleProjectIds } from "@/lib/permissions";
import { getSession } from "@/lib/session";

/** How `NotificationFilter` translates into an additional `where` condition
 *  — `"all"` doesn't restrict anything further. */
function scopeWhere(filter: NotificationFilter) {
  if (filter === "workspace") return { projectId: null };
  if (filter === "project") return { projectId: { not: null } };
  return {};
}

/**
 * The logged-in user's inbox in the active workspace, newest first.
 *
 * For an issue event, project and `identifier` (`PREFIX-KEY`) come from the
 * issue's *current* project: an issue moved to another project gets a new
 * key there, and the old prefix with the new number would name a different
 * issue (BARY-326). `moveIssueToProject` also carries the rows along; this
 * covers rows written before that.
 *
 * A project the reader can't see (the issue went to a private project they
 * aren't in, or they left one) names nothing: no project, no key, no title,
 * no preview text.
 */
export const getNotifications = cache(
  async (
    workspaceId: string,
    filter: NotificationFilter,
  ): Promise<NotificationRow[]> => {
    const session = await getSession();
    if (!session) return [];

    const [rows, visible] = await Promise.all([
      db.notification.findMany({
        where: {
          userId: session.userId,
          workspaceId,
          ...scopeWhere(filter),
        },
        orderBy: { createdAt: "desc" },
        take: 100,
        select: {
          id: true,
          type: true,
          createdAt: true,
          readAt: true,
          actorLabel: true,
          text: true,
          project: { select: { slug: true, name: true, prefix: true } },
          issue: {
            select: {
              key: true,
              title: true,
              status: true,
              project: {
                select: { id: true, slug: true, name: true, prefix: true },
              },
            },
          },
        },
      }),
      accessibleProjectIds(session.userId, workspaceId),
    ]);

    return rows.map((row) => {
      const hidden = row.issue && !visible.has(row.issue.project.id);
      const project = hidden ? null : (row.issue?.project ?? row.project);
      return {
        id: row.id,
        type: row.type as NotificationEvent,
        createdAt: row.createdAt.getTime(),
        read: row.readAt !== null,
        actorLabel: row.actorLabel,
        // The preview is the issue's content too (BARY-338).
        text: hidden ? "" : row.text,
        project: project ? { slug: project.slug, name: project.name } : null,
        issue:
          row.issue && !hidden
            ? {
                identifier: `${row.issue.project.prefix}-${row.issue.key}`,
                title: row.issue.title,
                status: row.issue.status,
              }
            : null,
      };
    });
  },
);

/** How many unread notifications are waiting in the active workspace — for
 *  the badge on the bell in UserMenu. */
export const getUnreadNotificationCount = cache(
  async (workspaceId: string): Promise<number> => {
    const session = await getSession();
    if (!session) return 0;

    return db.notification.count({
      where: { userId: session.userId, workspaceId, readAt: null },
    });
  },
);
