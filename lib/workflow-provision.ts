import type { Prisma } from "@/lib/generated/prisma/client";
import { defaultWorkflowRows } from "@/lib/workspace-defaults";

// Gives a workspace its own statuses, priorities and issue types (BARY-280).
// No `server-only`: the seed and `prisma/bootstrap.ts` call it too.

type Tx = Pick<
  Prisma.TransactionClient,
  "status" | "priority" | "issueType" | "workspace"
>;

/** Create the default values for a workspace that was just created. */
export async function provisionWorkflowValues(
  tx: Tx,
  workspaceId: string,
): Promise<void> {
  const rows = defaultWorkflowRows(workspaceId);
  await tx.status.createMany({ data: rows.statuses });
  await tx.priority.createMany({ data: rows.priorities });
  await tx.issueType.createMany({ data: rows.issueTypes });
}

/**
 * Give every workspace an empty catalog's defaults — a repair for a workspace
 * created outside the app (a script, a restored dump) or one left half-done
 * by an interrupted run. Each catalog is checked on its own: a workspace with
 * statuses but no priorities gets the default priorities only. A catalog with
 * even one row is left alone, since its values are the workspace's own.
 * Idempotent (`skipDuplicates`); run it inside a transaction. Returns how
 * many workspaces got anything.
 */
export async function ensureWorkflowValues(tx: Tx): Promise<number> {
  const rows = await tx.workspace.findMany({
    where: {
      OR: [
        { statuses: { none: {} } },
        { priorities: { none: {} } },
        { issueTypes: { none: {} } },
      ],
    },
    select: {
      id: true,
      _count: {
        select: { statuses: true, priorities: true, issueTypes: true },
      },
    },
  });
  for (const { id, _count } of rows) {
    const defaults = defaultWorkflowRows(id);
    if (_count.statuses === 0)
      await tx.status.createMany({
        data: defaults.statuses,
        skipDuplicates: true,
      });
    if (_count.priorities === 0)
      await tx.priority.createMany({
        data: defaults.priorities,
        skipDuplicates: true,
      });
    if (_count.issueTypes === 0)
      await tx.issueType.createMany({
        data: defaults.issueTypes,
        skipDuplicates: true,
      });
  }
  return rows.length;
}
