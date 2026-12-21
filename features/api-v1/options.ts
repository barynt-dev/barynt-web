import "server-only";
import { db } from "@/lib/db";
import { accessibleProjectIds, canEnterWorkspace } from "@/lib/permissions";
import { TYPE_ORDER } from "@/lib/statuses";

/**
 * The choices an issue field takes, as the workspace has defined them
 * (BARY-280: its own `Priority`/`IssueType` rows) — what a caller needs to know
 * before writing `priority`/`type`. Same shape of answer as
 * `listStatusesForUser` (`features/api-v1/views.ts`): sorted by `position`,
 * `null` when the caller isn't a member.
 */

/**
 * The rows of a workflow catalog (statuses, priorities, types) the caller may
 * see: workspace-wide ones, plus those of projects they can open. A project
 * they can't see doesn't reveal its own values — same rule as labels.
 */
export async function visibleWorkflowRows(userId: string, workspaceId: string) {
  const visible = [...(await accessibleProjectIds(userId, workspaceId))];
  return {
    workspaceId,
    OR: [{ projectId: null }, { projectId: { in: visible } }],
  };
}

/**
 * Where a value applies (BARY-283), the same for statuses, priorities and
 * types: `projectId` set — only in that project; `hiddenIn` — the projects
 * that don't offer this workspace value, of those the caller can see.
 */
export interface ApiWorkflowScope {
  projectId: string | null;
  hiddenIn: string[];
}

/** The `select` for `ApiWorkflowScope`, cut to the caller's projects. */
export async function workflowScopeSelect(userId: string, workspaceId: string) {
  const visible = [...(await accessibleProjectIds(userId, workspaceId))];
  return {
    projectId: true,
    hiddenIn: {
      where: { projectId: { in: visible } },
      select: { projectId: true },
    },
  } as const;
}

/** A row's `ApiWorkflowScope`. */
export function workflowScope(row: {
  projectId: string | null;
  hiddenIn: { projectId: string }[];
}): ApiWorkflowScope {
  return {
    projectId: row.projectId,
    hiddenIn: row.hiddenIn.map((h) => h.projectId),
  };
}

export interface ApiPriority extends ApiWorkflowScope {
  /** What `priority` takes when writing an issue. */
  id: number;
  key: string;
  name: string;
  color: string;
  position: number;
}

export interface ApiIssueTypeOption extends ApiWorkflowScope {
  /** What `type` takes when writing an issue. */
  id: string;
  name: string;
  color: string;
  position: number;
}

export async function listPrioritiesForUser(
  userId: string,
  workspaceId: string,
): Promise<ApiPriority[] | null> {
  if (!(await canEnterWorkspace(userId, workspaceId))) return null;
  const rows = await db.priority.findMany({
    where: await visibleWorkflowRows(userId, workspaceId),
    orderBy: { level: "asc" },
    select: {
      level: true,
      key: true,
      name: true,
      color: true,
      ...(await workflowScopeSelect(userId, workspaceId)),
    },
  });
  // `id` is the level — what `Issue.priority` stores. `position` stays the
  // level too, as it was before BARY-280, so existing clients keep sorting
  // the same way.
  return rows.map((r) => ({
    id: r.level,
    key: r.key,
    name: r.name,
    color: r.color,
    position: r.level,
    ...workflowScope(r),
  }));
}

export async function listIssueTypesForUser(
  userId: string,
  workspaceId: string,
): Promise<ApiIssueTypeOption[] | null> {
  if (!(await canEnterWorkspace(userId, workspaceId))) return null;
  const rows = await db.issueType.findMany({
    where: await visibleWorkflowRows(userId, workspaceId),
    orderBy: TYPE_ORDER,
    select: {
      key: true,
      name: true,
      color: true,
      position: true,
      ...(await workflowScopeSelect(userId, workspaceId)),
    },
  });
  return rows.map(({ key, projectId, hiddenIn, ...t }) => ({
    id: key,
    ...t,
    ...workflowScope({ projectId, hiddenIn }),
  }));
}
