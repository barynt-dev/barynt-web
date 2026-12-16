import "server-only";
import { db } from "@/lib/db";

/**
 * Keeps only the label ids that belong to the workspace. `Issue.labels` is a
 * plain id array without a foreign key, so nothing else stops a label of
 * another workspace from landing on an issue, and its name from then showing
 * up in this one's payloads.
 */
export async function labelsOfWorkspace(
  labelIds: string[],
  workspaceId: string,
): Promise<string[]> {
  const ids = [...new Set(labelIds)];
  if (ids.length === 0) return [];
  const rows = await db.label.findMany({
    where: { id: { in: ids }, workspaceId },
    select: { id: true },
  });
  const ok = new Set(rows.map((r) => r.id));
  return ids.filter((id) => ok.has(id));
}
