import "server-only";
import type {
  WidgetData,
  WorkloadRow,
} from "@/features/dashboard/widgets/types";
import {
  type GroupField,
  isCustomWidgetField,
  isMatrixCustomField,
  type Measure,
  type Widget,
} from "@/features/dashboard/widgets/widgets";
import type { IssueFilter } from "@/features/issues/filters/filter";
import { db } from "@/lib/db";
import {
  type Ctx,
  DAY,
  ISSUE_SELECT,
  mapIssue,
  mapUser,
  USER_SELECT,
  type Where,
} from "./context";
import { axisFor, COLUMN } from "./distribution";
import { issueOrder } from "./issue-lists";
import {
  AGG_SELECT,
  avg,
  boardHref,
  fieldIdOf,
  keysOf,
  OPEN_PARAM,
  round1,
  weightOf,
} from "./issue-metrics";

export async function workload(
  ctx: Ctx,
  where: Where,
  own: IssueFilter | undefined,
): Promise<WidgetData> {
  const rows = await db.issue.groupBy({
    by: ["assigneeId", "status"],
    where: { AND: [where, { status: { notIn: ctx.closed } }] },
    _count: { _all: true },
  });
  const ids = [
    ...new Set(
      rows.map((r) => r.assigneeId).filter((id): id is string => !!id),
    ),
  ];
  const users = await db.user.findMany({
    where: { id: { in: ids } },
    select: USER_SELECT,
  });
  const byId = new Map(
    await Promise.all(
      users.map(async (u) => [u.id, await mapUser(u)] as const),
    ),
  );
  const totals = new Map<string, { open: number; inProgress: number }>();
  for (const row of rows) {
    const key = row.assigneeId ?? "";
    const entry = totals.get(key) ?? { open: 0, inProgress: 0 };
    entry.open += row._count._all;
    if (ctx.started.includes(row.status)) entry.inProgress += row._count._all;
    totals.set(key, entry);
  }
  const list: WorkloadRow[] = [...totals.entries()]
    .map(([id, counts]) => ({
      user: id ? (byId.get(id) ?? null) : null,
      ...counts,
    }))
    .sort(
      (a, b) =>
        b.open - a.open ||
        (a.user?.firstName ?? "").localeCompare(b.user?.firstName ?? ""),
    );
  // Each person opens the board with their open issues.
  const lookups = await ctx.slugs();
  const withHrefs = await Promise.all(
    list.map(async (row) => {
      const handle = row.user
        ? lookups.members.find((m) => m.id === row.user?.id)?.handle
        : null;
      const param: [string, string] | null = row.user
        ? handle
          ? ["assignee", handle]
          : null
        : ["assignee.empty", "1"];
      return {
        ...row,
        href: param ? await boardHref(ctx, own, [OPEN_PARAM, param]) : null,
      };
    }),
  );
  return { type: "workload", rows: withHrefs };
}

export async function matrix(
  ctx: Ctx,
  where: Where,
  rowField: GroupField,
  colField: GroupField,
  openOnly: boolean,
  measure: Measure,
): Promise<WidgetData> {
  // Labels, status groups and multi-choice fields can't be an axis (see
  // `MATRIX_FIELDS`, `isMatrixCustomField`); fall back to status.
  const axisOk = (field: GroupField) => {
    if (!isCustomWidgetField(field))
      return field !== "label" && field !== "statusCategory";
    const def = ctx.customFields.get(fieldIdOf(field));
    return !!def && isMatrixCustomField(def);
  };
  const rf = axisOk(rowField) ? rowField : "status";
  const cf =
    !axisOk(colField) || colField === rf
      ? rf === "status"
        ? "priority"
        : "status"
      : colField;
  const scoped = openOnly
    ? { AND: [where, { status: { notIn: ctx.closed } }] }
    : where;

  // The measure per cell, by "<row key>\u0000<col key>".
  const tally = new Map<string, number>();
  const rowKeys = new Set<string>();
  const colKeys = new Set<string>();
  const add = (rk: string, ck: string, value: number) => {
    rowKeys.add(rk);
    colKeys.add(ck);
    const cell = `${rk}\u0000${ck}`;
    tally.set(cell, (tally.get(cell) ?? 0) + value);
  };
  if (
    isCustomWidgetField(rf) ||
    isCustomWidgetField(cf) ||
    isCustomWidgetField(measure)
  ) {
    // A custom field on an axis, or a custom measure (BARY-197): counted in
    // memory, one key per axis.
    const rows = await db.issue.findMany({ where: scoped, select: AGG_SELECT });
    const weight = weightOf(measure);
    for (const row of rows)
      add(keysOf(ctx, row, rf)[0], keysOf(ctx, row, cf)[0], weight(row));
  } else {
    const r = COLUMN[rf as keyof typeof COLUMN];
    const c = COLUMN[cf as keyof typeof COLUMN];
    const rows = await db.issue.groupBy({
      by: r === c ? [r] : [r, c],
      where: scoped,
      _count: { _all: true },
      _sum: { storyPoints: true, estimateHours: true },
    });
    const keyOf = (row: Record<string, unknown>, column: string) =>
      String(row[column] ?? "_none");
    for (const row of rows)
      add(
        keyOf(row, r),
        keyOf(row, c),
        measure === "storyPoints"
          ? (row._sum.storyPoints ?? 0)
          : measure === "estimate"
            ? (row._sum.estimateHours ?? 0)
            : row._count._all,
      );
  }
  const [rowAxis, colAxis] = await Promise.all([
    axisFor(ctx, rf, [...rowKeys]),
    axisFor(ctx, cf, [...colKeys]),
  ]);
  const rowsUsed = rowAxis.filter((s) => rowKeys.has(s.key)).slice(0, 12);
  const colsUsed = colAxis.filter((s) => colKeys.has(s.key)).slice(0, 8);
  const cells = rowsUsed.map((rs) =>
    colsUsed.map((cs) => round1(tally.get(`${rs.key}\u0000${cs.key}`) ?? 0)),
  );
  for (const [i, s] of rowsUsed.entries())
    s.count = cells[i].reduce((a, b) => a + b, 0);
  for (const [j, s] of colsUsed.entries())
    s.count = cells.reduce((a, row) => a + row[j], 0);
  // Nothing measured (e.g. no story points set): nothing to draw.
  if (cells.every((row) => row.every((v) => v === 0))) {
    return { type: "matrix", rows: [], cols: [], cells: [], max: 0 };
  }
  return {
    type: "matrix",
    rows: rowsUsed,
    cols: colsUsed,
    cells,
    max: Math.max(0, ...cells.flat()),
  };
}

/** Upper bounds of the age buckets, in days. */
const AGE_BOUNDS = [7, 14, 28, 90];

export async function age(
  ctx: Ctx,
  where: Where,
  sort: Widget["config"]["sort"],
): Promise<WidgetData> {
  const scoped: Where = { AND: [where, { status: { notIn: ctx.closed } }] };
  const [dates, oldest] = await Promise.all([
    db.issue.findMany({ where: scoped, select: { created: true } }),
    db.issue.findMany({
      where: scoped,
      select: ISSUE_SELECT,
      orderBy:
        sort === undefined || sort === "oldest"
          ? { created: "asc" }
          : issueOrder(sort),
      take: 5,
    }),
  ]);
  const now = Date.now();
  const days = dates.map((row) => (now - row.created.getTime()) / DAY);
  const buckets = [0, 0, 0, 0, 0];
  for (const d of days) {
    const i = AGE_BOUNDS.findIndex((bound) => d < bound);
    buckets[i < 0 ? 4 : i]++;
  }
  return {
    type: "age",
    buckets,
    avg: avg(days) === null ? null : Math.round(avg(days) ?? 0),
    oldest: await Promise.all(oldest.map((row) => mapIssue(ctx, row))),
  };
}
