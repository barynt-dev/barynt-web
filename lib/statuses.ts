import "server-only";
import { cache } from "react";
import { db } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";
import {
  CLOSED_CATEGORIES,
  isClosedCategory,
  type StatusCategory,
} from "@/lib/status-category";
import {
  defaultStatusId,
  moveFallbacks,
  type WorkflowValues,
} from "@/lib/workflow-values";

/**
 * Where a status lookup applies. Statuses belong to a workspace (BARY-280),
 * and the same key can mean another category in another workspace — a
 * lookup without one would mix them up. A project stands for its workspace.
 */
export type StatusScope = { workspaceId: string } | { projectId: string };

/**
 * Board order of statuses (BARY-283): by category, then the workspace's
 * own before a project's, then their position. A project's statuses so
 * stand after the workspace's in the same category, whatever the workspace
 * does to its order.
 */
export const STATUS_ORDER = [
  { category: "asc" },
  { projectId: { sort: "asc", nulls: "first" } },
  { position: "asc" },
  { key: "asc" },
] satisfies Prisma.StatusOrderByWithRelationInput[];

/** Order of issue types: the workspace's, then a project's, by position. */
export const TYPE_ORDER = [
  { projectId: { sort: "asc", nulls: "first" } },
  { position: "asc" },
  { key: "asc" },
] satisfies Prisma.IssueTypeOrderByWithRelationInput[];

function inScope(scope: StatusScope): Prisma.StatusWhereInput {
  return "workspaceId" in scope
    ? { workspaceId: scope.workspaceId }
    : { workspace: { projects: { some: { id: scope.projectId } } } };
}

/**
 * The keys of a workspace's statuses in these categories.
 *
 * `Issue.status` is a plain key without a relation to `Status`, so a Prisma
 * `where` can't filter on the category directly — queries ask for these keys
 * and filter with `status: { in: … }` instead. Deduplicated per request.
 */
export const statusKeysIn = cache(
  async (
    workspaceId: string,
    categories: readonly StatusCategory[],
  ): Promise<string[]> => {
    const rows = await db.status.findMany({
      where: { workspaceId, category: { in: [...categories] } },
      select: { key: true },
    });
    return rows.map((r) => r.key);
  },
);

/** `statusKeysIn` for a workspace or a project's workspace. */
export async function statusKeysInScope(
  scope: StatusScope,
  categories: readonly StatusCategory[],
): Promise<string[]> {
  if ("workspaceId" in scope)
    return statusKeysIn(scope.workspaceId, categories);
  const rows = await db.status.findMany({
    where: { ...inScope(scope), category: { in: [...categories] } },
    select: { key: true },
  });
  return rows.map((r) => r.key);
}

/** The keys of every status whose category closes an issue (BARY-161). */
export function closedStatusIds(workspaceId: string): Promise<string[]> {
  return statusKeysIn(workspaceId, CLOSED_CATEGORIES);
}

/** The category of a status, `undefined` for a key the scope doesn't have. */
export async function statusCategory(
  key: string,
  scope: StatusScope,
): Promise<StatusCategory | undefined> {
  const row = await db.status.findFirst({
    where: { ...inScope(scope), key },
    select: { category: true },
  });
  return row?.category;
}

/** Whether moving an issue to `key` closes it. An unknown key is open. */
export async function isClosedStatus(
  key: string,
  scope: StatusScope,
): Promise<boolean> {
  return isClosedCategory(await statusCategory(key, scope));
}

/**
 * The status a new issue in `projectId` starts in when none is given
 * (`defaultStatusId`: the marked default, else the first backlog/unstarted
 * status). `undefined` only for a workspace without any status.
 */
export async function defaultStatusKey(
  projectId: string,
): Promise<string | undefined> {
  const rows = await db.status.findMany({
    where: {
      ...inScope({ projectId }),
      OR: [{ projectId: null }, { projectId }],
    },
    orderBy: STATUS_ORDER,
    select: {
      key: true,
      category: true,
      isDefault: true,
      projectId: true,
      hiddenIn: { select: { projectId: true } },
    },
  });
  return defaultStatusId(
    rows.map((r) => ({
      id: r.key,
      category: r.category,
      isDefault: r.isDefault,
      projectId: r.projectId,
      hiddenIn: r.hiddenIn.map((h) => h.projectId),
    })),
    projectId,
  );
}

/**
 * The issue type a new issue in `projectId` gets when none is given: the
 * first type in order that the project offers (BARY-281).
 */
export async function defaultIssueTypeKey(
  projectId: string,
): Promise<string | undefined> {
  const rows = await db.issueType.findMany({
    where: offeredWhere(projectId),
    orderBy: TYPE_ORDER,
    select: { key: true },
    take: 1,
  });
  return rows[0]?.key;
}

/** The workflow rows `projectId` offers: its workspace's, workspace-wide or
 *  its own, and not hidden there. */
function offeredWhere(projectId: string) {
  return {
    workspace: { projects: { some: { id: projectId } } },
    OR: [{ projectId: null }, { projectId }],
    hiddenIn: { none: { projectId } },
  };
}

/**
 * Which of these values `projectId` doesn't offer, `null` if it offers them
 * all (BARY-281). An issue may only get a status, type or priority its
 * project offers. Pass only the values that change: an issue keeps a value
 * its project has hidden since, until someone changes it.
 */
export async function unofferedWorkflowValue(
  projectId: string,
  values: { status?: string; type?: string; priority?: number },
): Promise<"status" | "type" | "priority" | null> {
  const where = offeredWhere(projectId);
  const [status, type, priority] = await Promise.all([
    values.status === undefined
      ? true
      : db.status.findFirst({
          where: { ...where, key: values.status },
          select: { id: true },
        }),
    values.type === undefined
      ? true
      : db.issueType.findFirst({
          where: { ...where, key: values.type },
          select: { id: true },
        }),
    values.priority === undefined
      ? true
      : db.priority.findFirst({
          where: { ...where, level: values.priority },
          select: { id: true },
        }),
  ]);
  if (!status) return "status";
  if (!type) return "type";
  if (!priority) return "priority";
  return null;
}

/** The values of `patch` that differ from `current` — what
 *  `unofferedWorkflowValue` should check on an update. */
export function changedWorkflowValues(
  current: { status: string; type: string; priority: number },
  patch: { status?: string; type?: string; priority?: number },
): { status?: string; type?: string; priority?: number } {
  return {
    ...(patch.status !== undefined &&
      patch.status !== current.status && { status: patch.status }),
    ...(patch.type !== undefined &&
      patch.type !== current.type && { type: patch.type }),
    ...(patch.priority !== undefined &&
      patch.priority !== current.priority && { priority: patch.priority }),
  };
}

/**
 * What an issue moving into `projectId` gets in place of the values that
 * project doesn't offer (`moveFallbacks`, BARY-283) — for a move that
 * names no replacement, such as one through the API.
 */
export async function moveFallbackValues(
  projectId: string,
  current: WorkflowValues,
): Promise<Partial<WorkflowValues>> {
  const where = { workspace: { projects: { some: { id: projectId } } } };
  const hidden = { hiddenIn: { select: { projectId: true } } } as const;
  const [statuses, issueTypes, priorities] = await Promise.all([
    db.status.findMany({
      where,
      orderBy: STATUS_ORDER,
      select: {
        key: true,
        category: true,
        isDefault: true,
        projectId: true,
        ...hidden,
      },
    }),
    db.issueType.findMany({
      where,
      orderBy: TYPE_ORDER,
      select: { key: true, projectId: true, ...hidden },
    }),
    db.priority.findMany({
      where,
      select: { level: true, projectId: true, ...hidden },
    }),
  ]);
  const hiddenIn = (row: { hiddenIn: { projectId: string }[] }) =>
    row.hiddenIn.map((h) => h.projectId);
  return moveFallbacks(current, projectId, {
    statuses: statuses.map((s) => ({
      id: s.key,
      category: s.category,
      isDefault: s.isDefault,
      projectId: s.projectId,
      hiddenIn: hiddenIn(s),
    })),
    issueTypes: issueTypes.map((t) => ({
      id: t.key,
      projectId: t.projectId,
      hiddenIn: hiddenIn(t),
    })),
    priorities: priorities.map((p) => ({
      id: p.level,
      projectId: p.projectId,
      hiddenIn: hiddenIn(p),
    })),
  });
}
