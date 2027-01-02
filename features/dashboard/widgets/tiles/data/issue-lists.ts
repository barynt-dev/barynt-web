import "server-only";
import type {
  AttentionReason,
  WidgetData,
} from "@/features/dashboard/widgets/types";
import { elementOf, type Widget } from "@/features/dashboard/widgets/widgets";
import type { IssueFilter } from "@/features/issues/filters/filter";
import { db } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";
import { attentionParams, staleSince } from "./attention-params";
import { relevantParam, relevantWhere } from "./attention-relevance";
import {
  type Ctx,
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
  filter?: IssueFilter,
  audience: Widget["config"]["audience"] = "relevant",
): Promise<WidgetData> {
  // Only what concerns whoever looks, unless the widget says "all"
  // (BARY-346). The dashboard's "Mine" narrows on top either way.
  const members =
    audience === "all"
      ? []
      : await db.projectMember.findMany({
          where: {
            userId: ctx.userId,
            projectId: { in: ctx.resolved.projectIds },
          },
          select: { project: { select: { id: true, slug: true } } },
        });
  const memberProjects = members.map((m) => m.project);
  // Ordered by a field, the list simply follows it; "urgency" (the
  // default) ranks by the reason below (BARY-182).
  const byField = sort !== undefined && sort !== "urgency";
  const today = todayStart(ctx.timeZone);
  const staleBefore = staleSince(STALE_DAYS);
  const scoped: Where = {
    AND: [
      where,
      audience === "all"
        ? {}
        : relevantWhere(
            ctx.userId,
            memberProjects.map((p) => p.id),
          ),
      { status: { notIn: ctx.closed } },
      {
        OR: [
          { dueDate: { lt: today } },
          { priority: { gte: 3 } },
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
  const reasonOf = (row: IssueRow): AttentionReason =>
    row.dueDate && row.dueDate < today
      ? "overdue"
      : row.priority >= 4 && !row.assignee
        ? "unassigned"
        : row.priority >= 3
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
  const { priorities } = await ctx.slugs();
  return {
    type: "attention",
    total,
    // The whole list, filtered the same way (BARY-345).
    href: await boardHref(
      ctx,
      filter,
      [
        ...attentionParams(priorities, staleBefore),
        ...(audience === "all"
          ? []
          : [
              relevantParam(
                priorities,
                memberProjects.map((p) => p.slug),
              ),
            ]),
      ],
      "list",
    ),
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
    // The whole list: the header, "Show all" and the "Open as list →"
    // element lead there (BARY-345).
    href: await boardHref(
      ctx,
      widget.config.filter,
      openOnly ? [OPEN_PARAM] : [],
      "list",
    ),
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
