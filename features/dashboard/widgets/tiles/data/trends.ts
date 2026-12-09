import "server-only";
import {
  sumStays,
  tallyFlow,
} from "@/features/dashboard/widgets/tiles/data/flow";
import type { WidgetData } from "@/features/dashboard/widgets/types";
import {
  type CycleBy,
  elementOf,
  type FlowBy,
  type Widget,
} from "@/features/dashboard/widgets/widgets";
import type { IssueFilter } from "@/features/issues/filters/filter";
import { bucketKey, step, truncate, type Window } from "@/lib/buckets";
import { db } from "@/lib/db";
import { CATEGORY_COLORS, type Ctx, DAY, type Where } from "./context";
import { axisFor, keepsOrder, sliceParams } from "./distribution";
import {
  avg,
  between,
  boardHref,
  bucketSums,
  cyclesIn,
  type Dated,
  datesIn,
  keysOf,
  percentile,
  round1,
} from "./issue-metrics";
import { cycleSpark } from "./numbers";

/** Buckets of the same length as `window`, from today forward — for due
 *  dates, which lie ahead. */
function forwardWindow(window: Window): Window {
  const from = truncate(new Date(), window.unit);
  const keys = window.keys.map((_, i) => bucketKey(step(from, window.unit, i)));
  return {
    from,
    to: step(from, window.unit, window.keys.length),
    unit: window.unit,
    keys,
  };
}

const SERIES_LIMIT = 6;

/**
 * A time series (BARY-170): created and closed side by side, or one date
 * — created, closed or due — on its own or split by a field. Each value
 * is a link to the board filtered to its bucket (and group).
 */
export async function flow(
  ctx: Ctx,
  where: Where,
  own: IssueFilter | undefined,
  config: Widget["config"],
): Promise<WidgetData> {
  const timeBy = config.timeBy ?? "createdClosed";
  const measure = config.measure ?? "count";
  const window = timeBy === "due" ? forwardWindow(ctx.window) : ctx.window;
  const starts = window.keys.map((key) => {
    const [y, m, dd] = key.split("-").map(Number);
    return new Date(y, m - 1, dd);
  });
  const end = (i: number) => starts[i + 1] ?? window.to;

  /** Board params for bucket `i` of a date. */
  const bucketParams = (
    by: Exclude<typeof timeBy, "createdClosed">,
    i: number,
  ): [string, string][] =>
    by === "created"
      ? between("created", starts[i], end(i))
      : by === "closed"
        ? [
            ["statusCategory", "completed"],
            ...between("updated", starts[i], end(i)),
          ]
        : between("dueDate", starts[i], end(i));

  const series = async (
    key: string,
    label: string,
    color: string,
    values: number[],
    params: (i: number) => [string, string][],
  ) => ({
    key,
    label,
    color,
    values,
    total: round1(values.reduce((a, b) => a + b, 0)),
    hrefs: await Promise.all(
      values.map((v, i) => (v ? boardHref(ctx, own, params(i)) : null)),
    ),
  });

  // "Previous period": the main series a range earlier, bucket by bucket.
  const previousOf = async (
    column: "created" | "closedAt",
  ): Promise<number[] | null> => {
    if (!elementOf({ id: "", type: "flow", size: "XL", config }, "previous"))
      return null;
    const prev = ctx.previous;
    const items = await datesIn(where, column, prev.from, prev.to, measure);
    return bucketSums(items, prev);
  };

  if (timeBy === "createdClosed") {
    const [created, closed, previous] = await Promise.all([
      datesIn(where, "created", window.from, window.to, measure),
      datesIn(where, "closedAt", window.from, window.to, measure),
      previousOf("created"),
    ]);
    return {
      type: "flow",
      dates: window.keys,
      previous,
      timeBy,
      series: [
        await series(
          "created",
          "",
          "var(--chart-1)",
          bucketSums(created, window),
          (i) => bucketParams("created", i),
        ),
        await series(
          "closed",
          "",
          "var(--chart-3)",
          bucketSums(closed, window),
          (i) => bucketParams("closed", i),
        ),
      ],
    };
  }

  const column =
    timeBy === "created"
      ? "created"
      : timeBy === "closed"
        ? "closedAt"
        : "dueDate";
  const items = await datesIn(where, column, window.from, window.to, measure);
  const split = config.splitBy;

  if (!split) {
    return {
      type: "flow",
      dates: window.keys,
      previous:
        timeBy === "due"
          ? null
          : await previousOf(timeBy === "created" ? "created" : "closedAt"),
      timeBy,
      series: [
        await series(
          "all",
          "",
          "var(--accent)",
          bucketSums(items, window),
          (i) => bucketParams(timeBy, i),
        ),
      ],
    };
  }

  // Split: one series per value, the biggest few, the rest as "other".
  const byKey = new Map<string, Dated[]>();
  for (const item of items)
    for (const key of keysOf(ctx, item.row, split))
      byKey.set(key, [...(byKey.get(key) ?? []), item]);
  const axis = await axisFor(ctx, split, [...byKey.keys()]);
  const ranked = axis
    .filter((slice) => byKey.has(slice.key))
    .map((slice) => ({
      slice,
      values: bucketSums(byKey.get(slice.key) ?? [], window),
    }))
    .sort((a, b) =>
      keepsOrder(ctx, split)
        ? 0
        : b.values.reduce((x, y) => x + y, 0) -
          a.values.reduce((x, y) => x + y, 0),
    );
  const shown = ranked.slice(0, SERIES_LIMIT);
  const rest = ranked.slice(SERIES_LIMIT);
  const out = await Promise.all(
    shown.map(async ({ slice, values }) => {
      const group = await sliceParams(ctx, split, slice.key);
      return series(slice.key, slice.label, slice.color, values, (i) => [
        ...bucketParams(timeBy, i),
        ...(group ?? []),
      ]);
    }),
  );
  if (rest.length) {
    const values = window.keys.map((_, i) =>
      round1(rest.reduce((a, r) => a + r.values[i], 0)),
    );
    out.push({
      key: "_other",
      label: "",
      color: "#8a9099",
      values,
      total: round1(values.reduce((a, b) => a + b, 0)),
      hrefs: values.map(() => null),
    });
  }
  return {
    type: "flow",
    dates: window.keys,
    previous: null,
    timeBy,
    series: out,
  };
}

export async function burnup(ctx: Ctx, where: Where): Promise<WidgetData> {
  const { window } = ctx;
  const [totalBefore, doneBefore, created, closed] = await Promise.all([
    db.issue.count({
      where: { AND: [where, { created: { lt: window.from } }] },
    }),
    db.issue.count({
      where: { AND: [where, { closedAt: { lt: window.from } }] },
    }),
    datesIn(where, "created", window.from, window.to),
    datesIn(where, "closedAt", window.from, window.to),
  ]);
  const c = bucketSums(created, window);
  const d = bucketSums(closed, window);
  let total = totalBefore;
  let done = doneBefore;
  return {
    type: "burnup",
    points: window.keys.map((date, i) => {
      total += c[i];
      done += d[i];
      return { date, total, done, added: c[i] };
    }),
  };
}

export async function cycle(
  ctx: Ctx,
  where: Where,
  by: CycleBy,
): Promise<WidgetData> {
  const { window, previous } = ctx;
  const [leadNow, leadBefore] = await Promise.all([
    cyclesIn(where, window.from, window.to),
    cyclesIn(where, previous.from, previous.to),
  ]);
  // Cycle time: from the first start instead of creation. Issues closed
  // without ever being started have no cycle time — they're counted aside.
  const [now, before] =
    by === "cycle"
      ? await Promise.all([fromStart(leadNow), fromStart(leadBefore)])
      : [leadNow, leadBefore];
  const sorted = now.map((x) => x.days).sort((a, b) => a - b);
  return {
    type: "cycle",
    avg: avg(sorted),
    previous: avg(before.map((x) => x.days)),
    p50: percentile(sorted, 0.5),
    p75: percentile(sorted, 0.75),
    p95: percentile(sorted, 0.95),
    points: now.slice(0, 300).map((row) => ({
      id: row.id,
      ref: `${ctx.prefixes.get(row.projectId) ?? "?"}-${row.key}`,
      title: row.title,
      closed: row.closedAt.getTime(),
      days: Math.round(row.days * 10) / 10,
    })),
    spark: cycleSpark(now, window),
    by,
    unstarted: leadNow.length - now.length,
  };
}

/** Closed issues measured from their first start (BARY-171) — the first
 *  move into a "started" status. Never started: left out. */
async function fromStart<
  T extends { id: string; closedAt: Date; days: number },
>(rows: T[]): Promise<T[]> {
  if (rows.length === 0) return rows;
  const starts = await db.issueStatusEvent.findMany({
    where: { issueId: { in: rows.map((r) => r.id) }, toCategory: "started" },
    select: { issueId: true, at: true },
    orderBy: { at: "asc" },
    distinct: ["issueId"],
  });
  const startOf = new Map(starts.map((s) => [s.issueId, s.at]));
  return rows.flatMap((row) => {
    const start = startOf.get(row.id);
    if (!start || start > row.closedAt) return [];
    return [
      {
        ...row,
        days: (row.closedAt.getTime() - start.getTime()) / DAY,
      },
    ];
  });
}

// ─── Flow metrics from the status history (BARY-171) ────────────────────────

/** The order bands stack in, bottom to top: done first, so it grows
 *  under everything else. Canceled issues aren't part of the flow. */
const FLOW_CATEGORIES = ["completed", "started", "unstarted", "backlog"];

/** Every status change of the issues in `where` before `until`, oldest
 *  first — where each issue stood at any moment up to then. */
async function statusEventsUntil(where: Where, until: Date) {
  return db.issueStatusEvent.findMany({
    where: { at: { lt: until }, issue: where },
    select: { issueId: true, toStatus: true, toCategory: true, at: true },
    orderBy: { at: "asc" },
    take: 100_000,
  });
}

/** The end of each bucket (the next one's start, the range's end for the
 *  last) — but never later than now. */
function bucketEnds(window: Window): number[] {
  const now = Date.now();
  return window.keys.map((_, i) => {
    const next = window.keys[i + 1];
    const end = next ? localDay(next).getTime() : window.to.getTime();
    return Math.min(end, now);
  });
}

/** `YYYY-MM-DD` as local midnight — the way bucket keys are made. */
function localDay(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** How a flow chart groups: the category's ladder, or each status. */
function flowGroups(ctx: Ctx, by: FlowBy) {
  if (by === "category") {
    return FLOW_CATEGORIES.map((key) => ({
      key,
      label: "",
      color: CATEGORY_COLORS[key],
      category: key,
    }));
  }
  return FLOW_CATEGORIES.flatMap((category) =>
    ctx.statuses
      .filter((s) => s.category === category)
      .reverse()
      .map((s) => ({ key: s.id, label: s.name, color: s.color, category })),
  );
}

/** Cumulative flow: how many issues sat in each category (or status) at
 *  the end of every bucket. */
export async function cfd(
  ctx: Ctx,
  where: Where,
  by: FlowBy,
  hideDone: boolean,
): Promise<WidgetData> {
  const { window } = ctx;
  const events = await statusEventsUntil(where, window.to);
  const groups = flowGroups(ctx, by).filter(
    (g) => !(hideDone && g.category === "completed"),
  );
  const values = tallyFlow(
    events,
    bucketEnds(window),
    groups.map((g) => g.key),
    (e) => (by === "category" ? e.toCategory : e.toStatus),
  );
  return {
    type: "cfd",
    dates: window.keys,
    bands: groups.map((g, i) => ({
      key: g.key,
      label: g.label,
      color: g.color,
      values: values[i],
    })),
  };
}

/** Time in status: how long a stay lasted, on average, for stays that
 *  ended in the range. Done and canceled never end — they're left out. */
export async function timeInStatus(
  ctx: Ctx,
  where: Where,
  by: FlowBy,
): Promise<WidgetData> {
  const { window } = ctx;
  const events = await statusEventsUntil(where, window.to);
  const open = flowGroups(ctx, by).filter(
    (g) => g.category !== "completed" && g.category !== "canceled",
  );
  const sums = sumStays(
    events,
    window.from.getTime(),
    open.map((g) => g.key),
    (e) => (by === "category" ? e.toCategory : e.toStatus),
  );
  return {
    type: "timeInStatus",
    // The ladder's order, top to bottom: backlog first.
    rows: [...open].reverse().flatMap((g) => {
      const sum = sums.get(g.key);
      return sum?.count
        ? [
            {
              key: g.key,
              label: g.label,
              color: g.color,
              days: round1(sum.ms / sum.count / DAY),
              count: sum.count,
            },
          ]
        : [];
    }),
  };
}
