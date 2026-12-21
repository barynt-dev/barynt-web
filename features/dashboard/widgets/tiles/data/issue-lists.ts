import "server-only";
import type {
  AttentionReason,
  WidgetData,
} from "@/features/dashboard/widgets/types";
import { elementOf, type Widget } from "@/features/dashboard/widgets/widgets";
import { db } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";
import {
  type Ctx,
  DAY,
  ISSUE_SELECT,
  type IssueRow,
  LIST_LIMIT,
  mapIssue,
  STALE_DAYS,
  type Where,
} from "./context";
import { boardHref, OPEN_PARAM, todayStart } from "./issue-metrics";

export async function attention(
  ctx: Ctx,
  where: Where,
  sort: Widget["config"]["sort"],
): Promise<WidgetData> {
  // Ordered by a field, the list simply follows it; "urgency" (the
  // default) ranks by the reason below (BARY-182).
  const byField = sort !== undefined && sort !== "urgency";
  const today = todayStart();
  const staleBefore = new Date(Date.now() - STALE_DAYS * DAY);
  const scoped: Where = {
    AND: [
      where,
      { status: { notIn: ctx.closed } },
      {
        OR: [
          { dueDate: { lt: today } },
          { priority: { in: ctx.attention } },
          { status: { in: ctx.started }, updated: { lt: staleBefore } },
        ],
      },
    ],
  };
  const [rows, total] = await Promise.all([
    db.issue.findMany({
      where: scoped,
      select: ISSUE_SELECT,
      orderBy: byField
        ? issueOrder(sort)
        : [{ priority: "desc" }, { updated: "asc" }],
      take: byField ? LIST_LIMIT : 200,
    }),
    db.issue.count({ where: scoped }),
  ]);
  // Priorities by their flags, not their level (BARY-281).
  const urgent = new Set(
    ctx.priorities.filter((p) => p.urgent).map((p) => p.id),
  );
  const reasonOf = (row: IssueRow): AttentionReason =>
    row.dueDate && row.dueDate < today
      ? "overdue"
      : urgent.has(row.priority) && !row.assignee
        ? "unassigned"
        : ctx.attention.includes(row.priority)
          ? "urgent"
          : "stale";
  const rank: Record<AttentionReason, number> = {
    overdue: 0,
    unassigned: 1,
    urgent: 2,
    stale: 3,
  };
  const picked = rows
    .map((row) => ({ row, reason: reasonOf(row) }))
    .sort((a, b) => (byField ? 0 : rank[a.reason] - rank[b.reason]))
    .slice(0, LIST_LIMIT);
  return {
    type: "attention",
    total,
    issues: await Promise.all(
      picked.map(async ({ row, reason }) => ({
        ...(await mapIssue(ctx, row)),
        reason,
      })),
    ),
  };
}

/** A list widget's order — "updated" for anything else. */
export function issueOrder(
  sort: Widget["config"]["sort"],
): Prisma.IssueOrderByWithRelationInput[] {
  return sort === "created"
    ? [{ created: "desc" }]
    : sort === "dueDate"
      ? [{ dueDate: { sort: "asc", nulls: "last" } }, { priority: "desc" }]
      : sort === "priority"
        ? [{ priority: "desc" }, { updated: "desc" }]
        : [{ updated: "desc" }];
}

export async function issues(
  ctx: Ctx,
  where: Where,
  sort: Widget["config"]["sort"],
  openOnly: boolean,
  widget: Widget,
): Promise<WidgetData> {
  const scoped = openOnly
    ? { AND: [where, { status: { notIn: ctx.closed } }] }
    : where;
  const orderBy = issueOrder(sort);
  const [rows, total] = await Promise.all([
    db.issue.findMany({
      where: scoped,
      select: ISSUE_SELECT,
      orderBy,
      take: Math.min(
        30,
        Math.max(1, elementOf(widget, "rows")?.value ?? LIST_LIMIT),
      ),
    }),
    db.issue.count({ where: scoped }),
  ]);
  // The labels column needs names and colors.
  const labelIds = elementOf(widget, "col_labels")
    ? [...new Set(rows.flatMap((r) => r.labels))]
    : [];
  const labels = labelIds.length
    ? new Map(
        (
          await db.label.findMany({
            where: { id: { in: labelIds } },
            select: { id: true, name: true, color: true },
          })
        ).map((l) => [l.id, l]),
      )
    : null;
  return {
    type: "issues",
    total,
    // "Open as list →" (element "link").
    href: elementOf(widget, "link")
      ? await boardHref(ctx, widget.config.filter, openOnly ? [OPEN_PARAM] : [])
      : null,
    issues: await Promise.all(
      rows.map(async (row) => ({
        ...(await mapIssue(ctx, row)),
        ...(labels && {
          labels: row.labels.flatMap((id) => {
            const l = labels.get(id);
            return l ? [{ name: l.name, color: l.color }] : [];
          }),
        }),
      })),
    ),
  };
}
