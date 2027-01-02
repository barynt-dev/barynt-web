import "server-only";
import {
  type CustomWidgetField,
  elementOf,
  type GroupField,
  isCustomWidgetField,
  type KpiMetric,
  type Measure,
  type Widget,
} from "@/features/dashboard/widgets/widgets";
import { todayAsDueDate } from "@/features/issues/fields/due-date";
import {
  type FilterNode,
  type IssueFilter,
  namesArchive,
} from "@/features/issues/filters/filter";
import {
  filterToParams,
  idToSlug,
  mapFilterValues,
  type SlugLookups,
} from "@/features/issues/filters/filter-url";
import { bucketKey, truncate, type Window } from "@/lib/buckets";
import { narrowFieldValue } from "@/lib/custom-fields";
import { db } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";
import { type Ctx, DAY, filterWhere, type Where } from "./context";

/** The issues a number counts, as a `where` — for its "second number" and
 *  its mini list (elements). */
export function metricWhere(ctx: Ctx, metric: KpiMetric): Where {
  const open: Where = { status: { notIn: ctx.closed } };
  const inWindow = { gte: ctx.window.from, lt: ctx.window.to };
  switch (metric) {
    case "open":
      return open;
    case "inProgress":
      return { status: { in: ctx.started } };
    case "inReview":
      return { status: "in_review" };
    case "created":
      return { created: inWindow };
    case "closed":
    case "cycleTime":
      return { closedAt: inWindow };
    case "overdue":
      return { ...open, dueDate: { lt: todayStart(ctx.timeZone) } };
    case "dueSoon":
      return {
        ...open,
        dueDate: {
          gte: todayStart(ctx.timeZone),
          lt: new Date(todayStart(ctx.timeZone).getTime() + 7 * DAY),
        },
      };
    case "unassigned":
      return { ...open, assigneeId: null };
    case "urgent":
      return { ...open, priority: { gte: 4 } };
    case "total":
      return {};
  }
}

/** "Second number": the same set narrowed by an extra filter. */
export async function secondNumber(
  ctx: Ctx,
  base: Where,
  widget: Widget,
  extra: [string, string][],
  measure: Measure,
): Promise<{ value: number; href: string | null } | null> {
  const second = elementOf(widget, "second");
  if (!second?.filter?.rules.length) return null;
  const narrow = await filterWhere(second.filter);
  const own = widget.config.filter;
  const both: IssueFilter = {
    op: "and",
    rules: [...(own?.rules ?? []), ...second.filter.rules],
  };
  return {
    value: await measureOf({ AND: [base, narrow] }, measure),
    href: await boardHref(ctx, both, extra),
  };
}

/**
 * The board, filtered to exactly what a number counts: the dashboard's
 * scope ("mine"), a view's filter, the widget's own filter and the metric's
 * condition. Rules joined by AND — the board reads repeated keys as such;
 * `or` groups go into one parameter (segments split by `|`, also AND-ed),
 * so the page never gets an array for it. `view: "list"` opens the list
 * instead, which shows sub-issues like the widgets count them (BARY-345).
 */
export async function boardHref(
  ctx: Ctx,
  own: IssueFilter | undefined,
  extra: [string, string][],
  view: "board" | "list" = "board",
): Promise<string> {
  const lookups = await withReferencedUsers(await ctx.slugs(), [
    ctx.resolved.viewFilter,
    own,
  ]);
  const pairs: [string, string][] = [];
  const add = (filter: IssueFilter | null | undefined) => {
    if (!filter?.rules.length) return;
    pairs.push(...filterToParams(mapFilterValues(filter, idToSlug(lookups))));
  };
  add(ctx.resolved.viewFilter);
  add(own);
  // The page lifts its "no archived issues" once a filter names the
  // archive; every count here keeps it, so the link has to say so.
  if (namesArchive(ctx.resolved.viewFilter) || namesArchive(own))
    add({ op: "and", rules: [{ field: "archived", is: "empty" }] });
  if (ctx.scope === "mine") pairs.push(["assignee", "@me"]);
  pairs.push(...extra);
  const params = new URLSearchParams();
  const groups: string[] = [];
  for (const [key, value] of pairs)
    if (key === "or") groups.push(value);
    else params.append(key, value);
  if (groups.length) params.append("or", groups.join("|"));
  const query = params.toString();
  const base = view === "list" ? ctx.listBase : ctx.boardBase;
  return query ? `${base}?${query}` : base;
}

import { OPEN_PARAM } from "./attention-params";

export { OPEN_PARAM };

/** What a number counts, as board filter parameters. */
/** Board params for a date column within `[from, to)`. The board's
 *  "after" starts the day after, its "before" ends the day before — so
 *  the day before `from`, and `to` itself. */
export function between(
  field: "created" | "updated" | "dueDate",
  from: Date,
  to?: Date,
): [string, string][] {
  const before = new Date(from);
  before.setDate(before.getDate() - 1);
  return [
    [`${field}.after`, bucketKey(before)],
    ...(to ? ([[`${field}.before`, bucketKey(to)]] as [string, string][]) : []),
  ];
}

export function metricParams(ctx: Ctx, metric: KpiMetric): [string, string][] {
  switch (metric) {
    case "open":
      return [OPEN_PARAM];
    case "inProgress":
      return [["statusCategory", "started"]];
    case "inReview":
      return [["status", "in_review"]];
    case "created":
      return between("created", ctx.window.from);
    case "closed":
    case "cycleTime":
      return [
        ["statusCategory", "completed"],
        ...between("updated", ctx.window.from),
      ];
    case "overdue":
      return [OPEN_PARAM, ["dueDate.within", "overdue"]];
    case "dueSoon":
      return [OPEN_PARAM, ["dueDate.within", "next_7_days"]];
    case "unassigned":
      return [OPEN_PARAM, ["assignee.empty", "1"]];
    case "urgent": {
      const top = [...ctx.priorities].sort((a, b) => b.id - a.id)[0];
      return top ? [OPEN_PARAM, ["priority", top.key]] : [OPEN_PARAM];
    }
    case "total":
      return [];
  }
}

/** Today as a stored due date (midnight UTC of the viewer's day,
 *  BARY-322/335) — what "overdue" and "due soon" compare against. */
export const todayStart = (timeZone?: string) =>
  new Date(todayAsDueDate(new Date(), timeZone));

// ── Time series helpers ─────────────────────────────────────────────────────

/** The fields every measured read needs — a weight and every group key. */
export const AGG_SELECT = {
  storyPoints: true,
  estimateHours: true,
  status: true,
  priority: true,
  type: true,
  assigneeId: true,
  projectId: true,
  labels: true,
  // Custom fields as groupings and measures (BARY-197).
  fieldValues: { select: { fieldId: true, value: true } },
} as const;

type AggRow = Prisma.IssueGetPayload<{ select: typeof AGG_SELECT }>;

/** The field id behind `cf:<id>`. */
export const fieldIdOf = (ref: CustomWidgetField) => ref.slice(3);

/** An issue's value of a custom field, narrowed; `null` when it has none. */
function customValueOf(row: AggRow, ref: CustomWidgetField) {
  const id = fieldIdOf(ref);
  const found = row.fieldValues.find((v) => v.fieldId === id);
  return found ? narrowFieldValue(found.value) : null;
}

/** What one issue adds to a measure (BARY-170) — a custom number field's
 *  value, or nothing without one (BARY-197). */
export function weightOf(measure: Measure): (row: AggRow) => number {
  if (isCustomWidgetField(measure))
    return (row) => {
      const v = customValueOf(row, measure);
      return typeof v === "number" ? v : 0;
    };
  if (measure === "storyPoints") return (row) => row.storyPoints ?? 0;
  if (measure === "estimate") return (row) => row.estimateHours ?? 0;
  return () => 1;
}

export const round1 = (n: number) => Math.round(n * 10) / 10;

/** Issues (or their points/hours) matching `where` — one number. */
export async function measureOf(
  where: Where,
  measure: Measure,
): Promise<number> {
  if (measure === "count") return db.issue.count({ where });
  if (isCustomWidgetField(measure)) {
    const rows = await db.issueFieldValue.findMany({
      where: { fieldId: fieldIdOf(measure), issue: where },
      select: { value: true },
    });
    return round1(
      rows.reduce((sum, r) => {
        const v = narrowFieldValue(r.value);
        return sum + (typeof v === "number" ? v : 0);
      }, 0),
    );
  }
  const result = await db.issue.aggregate({
    where,
    _sum: { storyPoints: true, estimateHours: true },
  });
  return round1(
    measure === "storyPoints"
      ? (result._sum.storyPoints ?? 0)
      : (result._sum.estimateHours ?? 0),
  );
}

export interface Dated {
  date: Date;
  w: number;
  row: AggRow;
}

/** Sum weights per bucket of `window`, every bucket present. */
export function bucketSums(items: Dated[], window: Window): number[] {
  const index = new Map(window.keys.map((key, i) => [key, i]));
  const sums = window.keys.map(() => 0);
  for (const item of items) {
    const i = index.get(bucketKey(truncate(item.date, window.unit)));
    if (i !== undefined) sums[i] += item.w;
  }
  return sums.map(round1);
}

/** Issues whose date `column` falls in `[from, to)`, weighted. */
export async function datesIn(
  where: Where,
  column: "created" | "closedAt" | "dueDate",
  from: Date,
  to: Date,
  measure: Measure = "count",
): Promise<Dated[]> {
  const rows = await db.issue.findMany({
    where: { AND: [where, { [column]: { gte: from, lt: to } }] },
    select: { ...AGG_SELECT, [column]: true },
  });
  const weight = weightOf(measure);
  return rows.flatMap((row) => {
    const date = (row as unknown as Record<string, Date | null>)[column];
    return date ? [{ date, w: weight(row as AggRow), row: row as AggRow }] : [];
  });
}

/** The group key(s) of an issue for a custom field: a choice or a person
 *  by id, several for a multi-choice, `yes`/`no` for a checkbox. */
function customKeysOf(ctx: Ctx, row: AggRow, ref: CustomWidgetField): string[] {
  const field = ctx.customFields.get(fieldIdOf(ref));
  const value = customValueOf(row, ref);
  if (field?.type === "CHECKBOX") return [value === true ? "yes" : "no"];
  if (Array.isArray(value)) return value.length ? value : ["_none"];
  return typeof value === "string" && value ? [value] : ["_none"];
}

/** The group key(s) of an issue for a field — labels can be several. */
export function keysOf(ctx: Ctx, row: AggRow, field: GroupField): string[] {
  if (isCustomWidgetField(field)) return customKeysOf(ctx, row, field);
  switch (field) {
    case "status":
      return [row.status];
    case "statusCategory":
      return [ctx.statusById.get(row.status)?.category ?? "backlog"];
    case "priority":
      return [String(row.priority)];
    case "type":
      return [row.type];
    case "assignee":
      return [row.assigneeId ?? "_none"];
    case "project":
      return [row.projectId];
    case "label":
      return row.labels.length ? row.labels : ["_none"];
  }
}

/** Closed issues in a window with their cycle time in days. */
export async function cyclesIn(
  where: Where,
  from: Date,
  to: Date,
  take = 2000,
) {
  const rows = await db.issue.findMany({
    where: { AND: [where, { closedAt: { gte: from, lt: to } }] },
    select: {
      id: true,
      key: true,
      title: true,
      projectId: true,
      created: true,
      closedAt: true,
    },
    orderBy: { closedAt: "desc" },
    take,
  });
  return rows.flatMap((row) =>
    row.closedAt
      ? [
          {
            ...row,
            closedAt: row.closedAt,
            days:
              Math.max(0, row.closedAt.getTime() - row.created.getTime()) / DAY,
          },
        ]
      : [],
  );
}

export const avg = (values: number[]) =>
  values.length === 0
    ? null
    : Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10;

export function percentile(sorted: number[], p: number): number | null {
  if (sorted.length === 0) return null;
  const i = Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1);
  return Math.round(sorted[Math.max(0, i)] * 10) / 10;
}

/** Every plain value a filter names, at any depth. */
function filterValues(node: FilterNode | IssueFilter): string[] {
  if ("rules" in node) return node.rules.flatMap(filterValues);
  const value = node.value;
  if (typeof value === "string") return [value];
  if (Array.isArray(value))
    return value.filter((v): v is string => typeof v === "string");
  return [];
}

/**
 * The lookups plus anyone a filter names who is no longer in the workspace
 * (BARY-352): the widget counts by id, the link names people by handle —
 * without theirs, `idToSlug` dropped the rule and the list showed more
 * than the widget. The page resolves any handle.
 */
async function withReferencedUsers(
  lookups: SlugLookups,
  filters: (IssueFilter | null | undefined)[],
): Promise<SlugLookups> {
  const known = new Set(lookups.members.map((m) => m.id));
  const wanted = [
    ...new Set(filters.flatMap((f) => (f ? filterValues(f) : []))),
  ].filter((v) => !known.has(v));
  if (!wanted.length) return lookups;
  const users = await db.user.findMany({
    where: { id: { in: wanted } },
    select: { id: true, handle: true },
  });
  if (!users.length) return lookups;
  return {
    ...lookups,
    members: [
      ...lookups.members,
      ...users.flatMap((u) =>
        u.handle ? [{ id: u.id, handle: u.handle }] : [],
      ),
    ],
  };
}
