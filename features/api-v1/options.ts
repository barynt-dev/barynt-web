import "server-only";
import { db } from "@/lib/db";
import { canEnterWorkspace } from "@/lib/permissions";

/**
 * The choices an issue field takes, as the workspace has defined them
 * (BARY-280: its own `Priority`/`IssueType` rows) — what a caller needs to know
 * before writing `priority`/`type`. Same shape of answer as
 * `listStatusesForUser` (`features/api-v1/views.ts`): sorted by `position`,
 * `null` when the caller isn't a member.
 */

export interface ApiPriority {
  /** What `priority` takes when writing an issue. */
  id: number;
  key: string;
  name: string;
  color: string;
  position: number;
}

export interface ApiIssueTypeOption {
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
    where: { workspaceId },
    orderBy: { level: "asc" },
    select: { level: true, key: true, name: true, color: true },
  });
  // `id` is the level — what `Issue.priority` stores; `position` its place
  // in that order (the two were the same number before BARY-280).
  return rows.map((r, position) => ({
    id: r.level,
    key: r.key,
    name: r.name,
    color: r.color,
    position,
  }));
}

export async function listIssueTypesForUser(
  userId: string,
  workspaceId: string,
): Promise<ApiIssueTypeOption[] | null> {
  if (!(await canEnterWorkspace(userId, workspaceId))) return null;
  const rows = await db.issueType.findMany({
    where: { workspaceId },
    orderBy: [{ position: "asc" }, { key: "asc" }],
    select: { key: true, name: true, color: true, position: true },
  });
  return rows.map(({ key, ...t }) => ({ id: key, ...t }));
}
