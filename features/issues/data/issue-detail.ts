import { cache } from "react";
import { listAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import {
  accessFor,
  currentUserId,
  hasPermission,
  visibleProjectIds,
} from "@/lib/permissions";
import type {
  IssueAccess,
  IssueDetail,
  IssueRelationRef,
  LinkedIssue,
} from "@/types";
import {
  mapIssue,
  resolveIssueAttachments,
  withIssueAttachments,
} from "./mappers";

/**
 * What the current user is allowed to do with exactly this issue.
 *
 * Mirrors `updateIssue`/`deleteIssue` (`features/issues/data/actions.ts`) line
 * for line — the detail view (title, description, type, status, priority,
 * assignee, delete) therefore never offers a control that the server would
 * reject with `PermissionError` anyway. `issue.update.own`/
 * `issue.delete.own` depend on ownership, not just the role — hence this
 * lives here and not in `mapIssue` (which knows neither the user nor access).
 */
export async function issueAccessFor(issue: {
  reporterId: string;
  assigneeId: string | null;
  projectId: string;
}): Promise<IssueAccess> {
  const userId = await currentUserId();
  if (!userId)
    return {
      canEdit: false,
      canAssign: false,
      canDelete: false,
      canShare: false,
      canUpdateAnyComment: false,
      canDeleteAnyComment: false,
    };

  const access = await accessFor(userId, { projectId: issue.projectId });
  const isOwner = userId === issue.reporterId || userId === issue.assigneeId;

  const canEdit =
    access.has("issue.update.any") ||
    (access.has("issue.update.own") && isOwner);
  const canDelete =
    access.has("issue.delete.any") ||
    (access.has("issue.delete.own") && isOwner);

  return {
    canEdit,
    canAssign: canEdit && access.has("issue.assign"),
    canDelete,
    canShare: access.has("issue.share.manage"),
    canUpdateAnyComment: access.has("comment.update.any"),
    canDeleteAnyComment: access.has("comment.delete.any"),
  };
}

/** What `loadIssueRelations` below needs to build a `LinkedIssue`, including
 *  `reporterId` — `issueAccessFor` needs it to resolve `access`. */
const relationRefSelect = {
  id: true,
  key: true,
  title: true,
  status: true,
  projectId: true,
  assigneeId: true,
  reporterId: true,
  archivedAt: true,
} as const;

type RelationRefRow = {
  id: string;
  key: number;
  title: string;
  status: string;
  projectId: string;
  assigneeId: string | null;
  reporterId: string;
  archivedAt: Date | null;
};

/**
 * Parent, sub-issues, and blocks/relates-to/duplicates edges for the detail
 * view (BARY-1) — a separate query from `mapIssue` since only the genuine
 * detail loaders (`getIssueById`, `getIssueByRef`) need it, same reasoning
 * as `resolveIssueAttachments`.
 *
 * A related issue outside the projects the viewer can see is dropped rather
 * than shown as a bare id: the relation itself isn't secret (it's on *this*
 * issue, which the viewer can already see), but the other issue's title and
 * status would be — same restraint as `getSearchIssues`.
 */
async function loadIssueRelations(
  issueId: string,
  parentId: string | null,
  workspaceId: string,
): Promise<{
  parent: LinkedIssue | null;
  children: LinkedIssue[];
  siblings: LinkedIssue[];
  statusEvents: { status: string; at: number }[];
  relations: IssueRelationRef[];
}> {
  const visible = await visibleProjectIds(workspaceId);
  // Async, unlike `mapIssue`'s own helpers: `access` depends on
  // `issueAccessFor`, which resolves permissions per project — cheap here
  // since `accessFor` underneath is itself `cache()`d per (user, project).
  const toLinkedIssue = async (
    row: RelationRefRow,
  ): Promise<LinkedIssue | null> => {
    if (!visible.has(row.projectId)) return null;
    return {
      id: row.id,
      key: row.key,
      title: row.title,
      status: row.status,
      project: row.projectId,
      assignee: row.assigneeId,
      ...(row.archivedAt && { archived: true }),
      access: await issueAccessFor(row),
    };
  };

  const [parentRow, childRows, outgoing, incoming, siblingRows, events] =
    await Promise.all([
      parentId
        ? db.issue.findUnique({
            where: { id: parentId },
            select: relationRefSelect,
          })
        : Promise.resolve(null),
      db.issue.findMany({
        where: { parentId: issueId },
        select: relationRefSelect,
        orderBy: { created: "asc" },
      }),
      db.issueRelation.findMany({
        where: { issueId },
        select: {
          id: true,
          type: true,
          related: { select: relationRefSelect },
        },
        orderBy: { created: "asc" },
      }),
      db.issueRelation.findMany({
        where: { relatedId: issueId },
        select: { id: true, type: true, issue: { select: relationRefSelect } },
        orderBy: { created: "asc" },
      }),
      parentId
        ? db.issue.findMany({
            where: { parentId, id: { not: issueId } },
            select: relationRefSelect,
            orderBy: { created: "asc" },
          })
        : Promise.resolve([]),
      db.issueStatusEvent.findMany({
        where: { issueId },
        select: { toStatus: true, at: true },
        orderBy: { at: "asc" },
      }),
    ]);

  const relations: IssueRelationRef[] = (
    await Promise.all([
      ...outgoing.map(async (r) => {
        const issue = await toLinkedIssue(r.related);
        return issue
          ? { id: r.id, type: r.type, direction: "outgoing" as const, issue }
          : null;
      }),
      ...incoming.map(async (r) => {
        const issue = await toLinkedIssue(r.issue);
        return issue
          ? { id: r.id, type: r.type, direction: "incoming" as const, issue }
          : null;
      }),
    ])
  ).filter((r): r is IssueRelationRef => r !== null);

  const toLinkedIssues = (rows: RelationRefRow[]) =>
    Promise.all(rows.map(toLinkedIssue)).then((linked) =>
      linked.filter((c): c is LinkedIssue => c !== null),
    );
  const [parent, children, siblings] = await Promise.all([
    parentRow ? toLinkedIssue(parentRow) : Promise.resolve(null),
    toLinkedIssues(childRows),
    toLinkedIssues(siblingRows),
  ]);

  return {
    parent,
    children,
    siblings,
    statusEvents: events.map(({ toStatus, at }) => ({
      status: toStatus,
      at: at.getTime(),
    })),
    relations,
  };
}

/** Who hears about this issue — its assignee and reporter, and whoever
 *  watches it, minus whoever opted out (`IssueWatch`) — and whether the
 *  viewer is one of them. */
async function watchState(
  issue: { id: string; assigneeId: string | null; reporterId: string },
  viewerId: string | null,
) {
  const rows = await db.issueWatch.findMany({
    where: { issueId: issue.id },
    select: { userId: true, watching: true },
  });
  const muted = new Set(rows.filter((r) => !r.watching).map((r) => r.userId));
  const watchers = [
    ...new Set([
      issue.assigneeId,
      issue.reporterId,
      ...rows.filter((r) => r.watching).map((r) => r.userId),
    ]),
  ].filter((id): id is string => !!id && !muted.has(id));
  return {
    watchers,
    watching: !!viewerId && watchers.includes(viewerId),
  };
}

export async function getIssueById(id: string): Promise<IssueDetail | null> {
  const i = await db.issue.findUnique({
    where: { id },
    include: {
      comments: {
        orderBy: { created: "asc" },
        include: { reactions: true },
      },
      fieldValues: { select: { fieldId: true, value: true, title: true } },
      attachments: { orderBy: { created: "asc" } },
      project: { select: { workspaceId: true } },
    },
  });
  if (!i) return null;
  // A single issue by its id — the most direct route to someone else's
  // content, if nothing guards it here. `null` instead of an exception: the
  // callers turn that into a 404, and a 404 doesn't reveal that the issue exists.
  if (!(await hasPermission("project.view", { projectId: i.projectId })))
    return null;
  const access = await issueAccessFor(i);
  const attachments = await resolveIssueAttachments(i.attachments);
  const viewerId = await currentUserId();
  const [relations, activity] = await Promise.all([
    loadIssueRelations(i.id, i.parentId, i.project.workspaceId),
    listAudit({ targetId: i.id, projectId: i.projectId }),
  ]);
  return {
    ...withIssueAttachments(mapIssue(i, viewerId), attachments),
    archivedAt: i.archivedAt?.getTime() ?? null,
    ...(await watchState(i, viewerId)),
    access,
    ...relations,
    activity,
  };
}

/**
 * Resolves a reference of the form "PREFIX-123" within a workspace.
 *
 * Wrapped in `cache()`, because the detail page needs it twice within the
 * same request: once for `generateMetadata` (tab title) and once for the
 * page itself.
 */
export const getIssueByRef = cache(
  async (
    workspaceId: string,
    issueRef: string,
  ): Promise<IssueDetail | null> => {
    const match = issueRef.match(/^([A-Z0-9]+)-(\d+)$/i);
    if (!match) return null;
    const prefix = match[1].toUpperCase();
    const key = parseInt(match[2], 10);

    const project = await db.project.findFirst({
      where: { workspaceId, prefix },
    });
    if (!project) return null;
    if (!(await hasPermission("project.view", { projectId: project.id })))
      return null;

    const i = await db.issue.findUnique({
      where: { projectId_key: { projectId: project.id, key } },
      include: {
        comments: {
          orderBy: { created: "asc" },
          include: { reactions: true },
        },
        fieldValues: { select: { fieldId: true, value: true, title: true } },
        attachments: { orderBy: { created: "asc" } },
      },
    });
    if (!i) return null;
    const access = await issueAccessFor(i);
    const attachments = await resolveIssueAttachments(i.attachments);
    const viewerId = await currentUserId();
    const [relations, activity] = await Promise.all([
      loadIssueRelations(i.id, i.parentId, workspaceId),
      listAudit({ targetId: i.id, projectId: project.id }),
    ]);
    return {
      ...withIssueAttachments(mapIssue(i, viewerId), attachments),
      archivedAt: i.archivedAt?.getTime() ?? null,
      ...(await watchState(i, viewerId)),
      access,
      ...relations,
      activity,
    };
  },
);
