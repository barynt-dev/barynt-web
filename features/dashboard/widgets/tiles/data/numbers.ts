import "server-only";
import type { WidgetData } from "@/features/dashboard/widgets/types";
import {
  elementOf,
  type KpiMetric,
  type Measure,
  type Widget,
} from "@/features/dashboard/widgets/widgets";
import type { IssueFilter } from "@/features/issues/filters/filter";
import { bucketKey, truncate, type Window } from "@/lib/buckets";
import { db } from "@/lib/db";
import { type Ctx, DAY, ISSUE_SELECT, mapIssue, type Where } from "./context";
import {
  avg,
  boardHref,
  bucketSums,
  cyclesIn,
  datesIn,
  measureOf,
  metricParams,
  metricWhere,
  round1,
  secondNumber,
  todayStart,
  urgentLevels,
} from "./issue-metrics";

// ── The widgets ──────────────────────────────────────────────────────────────
export async function kpi(
  ctx: Ctx,
  where: Where,
  metric: KpiMetric,
  own: IssueFilter | undefined,
  measure: Measure,
  widget: Widget,
): Promise<WidgetData> {
  const params = metricParams(ctx, metric);
  // Without a review status the metric counts nothing, so it links nowhere.
  const linkless = metric === "inReview" && !ctx.review;
  const [href, data] = await Promise.all([
    linkless ? null : boardHref(ctx, own, params),
    kpiValue(ctx, where, metric, measure),
  ]);
  if (data.type !== "kpi") return data;
  const counted: Where = { AND: [where, metricWhere(ctx, metric)] };
  const list = elementOf(widget, "miniList");
  const [second, rows] = await Promise.all([
    secondNumber(ctx, counted, widget, params, measure),
    list
      ? db.issue.findMany({
          where: counted,
          select: ISSUE_SELECT,
          orderBy:
            list.sort === "updated"
              ? [{ updated: "desc" }]
              : list.sort === "dueDate"
                ? [
                    { dueDate: { sort: "asc", nulls: "last" } },
                    { priority: "desc" },
                  ]
                : [{ priority: "desc" }, { updated: "desc" }],
          take: Math.min(10, Math.max(1, list.value ?? 3)),
        })
      : Promise.resolve([]),
  ]);
  return {
    ...data,
    href,
    second,
    list: await Promise.all(rows.map((row) => mapIssue(ctx, row))),
  };
}

async function kpiValue(
  ctx: Ctx,
  where: Where,
  metric: KpiMetric,
  measure: Measure,
): Promise<WidgetData> {
  const { window, previous } = ctx;
  const open: Where = { status: { notIn: ctx.closed } };
  const count = (extra: Where) => measureOf({ AND: [where, extra] }, measure);

  switch (metric) {
    case "open": {
      const [now, created, closed] = await Promise.all([
        count(open),
        datesIn(where, "created", window.from, window.to, measure),
        datesIn(where, "closedAt", window.from, window.to, measure),
      ]);
      // Walk back from now: the open pile at each bucket's end.
      const c = bucketSums(created, window);
      const d = bucketSums(closed, window);
      const spark = window.keys.map(() => 0);
      let level = now;
      for (let i = window.keys.length - 1; i >= 0; i--) {
        spark[i] = round1(level);
        level -= c[i] - d[i];
      }
      return {
        type: "kpi",
        value: now,
        previous: round1(level),
        spark,
        href: null,
      };
    }
    case "created":
    case "closed": {
      const column = metric === "created" ? "created" : "closedAt";
      const [dates, before] = await Promise.all([
        datesIn(where, column, window.from, window.to, measure),
        count({ [column]: { gte: previous.from, lt: previous.to } }),
      ]);
      return {
        type: "kpi",
        value: round1(dates.reduce((a, d) => a + d.w, 0)),
        previous: before,
        spark: bucketSums(dates, window),
        href: null,
      };
    }
    case "cycleTime": {
      const [now, before] = await Promise.all([
        cyclesIn(where, window.from, window.to),
        cyclesIn(where, previous.from, previous.to),
      ]);
      return {
        type: "kpi",
        value: avg(now.map((x) => x.days)),
        previous: avg(before.map((x) => x.days)),
        spark: cycleSpark(now, window).map((v) => v ?? 0),
        href: null,
      };
    }
    case "inProgress":
      return stock(await count({ status: { in: ctx.started } }));
    case "inReview":
      return stock(ctx.review ? await count({ status: ctx.review }) : 0);
    case "overdue":
      return stock(await count({ ...open, dueDate: { lt: todayStart() } }));
    case "dueSoon":
      return stock(
        await count({
          ...open,
          dueDate: {
            gte: todayStart(),
            lt: new Date(todayStart().getTime() + 7 * DAY),
          },
        }),
      );
    case "unassigned":
      return stock(await count({ ...open, assigneeId: null }));
    case "urgent":
      return stock(
        await count({ ...open, priority: { in: urgentLevels(ctx) } }),
      );
    case "total":
      return stock(await count({}));
  }
}

const stock = (value: number): WidgetData => ({
  type: "kpi",
  value,
  previous: null,
  spark: null,
  href: null,
});

export function cycleSpark(
  rows: { closedAt: Date; days: number }[],
  window: Window,
): (number | null)[] {
  const index = new Map(window.keys.map((key, i) => [key, i]));
  const sums = window.keys.map(() => [] as number[]);
  for (const row of rows) {
    const i = index.get(bucketKey(truncate(row.closedAt, window.unit)));
    if (i !== undefined) sums[i].push(row.days);
  }
  return sums.map(avg);
}

export async function progress(
  ctx: Ctx,
  where: Where,
  measure: Measure,
): Promise<WidgetData> {
  const canceled = ctx.closed.filter((id) => !ctx.completed.includes(id));
  const scoped: Where = { AND: [where, { status: { notIn: canceled } }] };
  const [total, done, inProgress] = await Promise.all([
    measureOf(scoped, measure),
    measureOf({ AND: [where, { status: { in: ctx.completed } }] }, measure),
    measureOf({ AND: [where, { status: { in: ctx.started } }] }, measure),
  ]);
  return { type: "progress", total, done, inProgress, href: null };
}
