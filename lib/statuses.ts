import "server-only";
import { cache } from "react";
import { db } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";
import {
  CLOSED_CATEGORIES,
  isClosedCategory,
  type StatusCategory,
} from "@/lib/status-category";

/**
 * Where a status lookup applies. Statuses belong to a workspace (BARY-280),
 * and the same key can mean another category in another workspace — a
 * lookup without one would mix them up. A project stands for its workspace.
 */
export type StatusScope = { workspaceId: string } | { projectId: string };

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
