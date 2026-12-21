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
 * Give every workspace that has no statuses at all the defaults — a repair
 * for a workspace created outside the app (a script, a restored dump).
 * Idempotent: a workspace with even one status is left alone, since its
 * values are its own business. Returns how many workspaces were filled.
 */
export async function ensureWorkflowValues(tx: Tx): Promise<number> {
  const empty = await tx.workspace.findMany({
    where: { statuses: { none: {} } },
    select: { id: true },
  });
  for (const { id } of empty) await provisionWorkflowValues(tx, id);
  return empty.length;
}
