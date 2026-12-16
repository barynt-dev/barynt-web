import "server-only";
import { db } from "@/lib/db";

/**
 * Keeps only the label ids an issue in this project may carry: labels of its
 * workspace that are either workspace-wide or the project's own (the same
 * rule `moveIssueToProject` applies). `Issue.labels` is a plain id array
 * without a foreign key, so nothing else stops a label of another workspace
 * or a private project from landing on an issue, and its name from then
 * showing up in payloads.
 */
export async function labelsForProject(
  labelIds: string[],
  where: { workspaceId: string; projectId: string },
): Promise<string[]> {
  const ids = [...new Set(labelIds)];
  if (ids.length === 0) return [];
  const rows = await db.label.findMany({
    where: {
      id: { in: ids },
      workspaceId: where.workspaceId,
      OR: [{ projectId: null }, { projectId: where.projectId }],
    },
    select: { id: true },
  });
  const ok = new Set(rows.map((r) => r.id));
  return ids.filter((id) => ok.has(id));
}
