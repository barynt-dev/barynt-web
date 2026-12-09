import "server-only";
import type { Slice, WidgetData } from "@/features/dashboard/widgets/types";
import type { GroupField, Measure } from "@/features/dashboard/widgets/widgets";
import type { IssueFilter } from "@/features/issues/filters/filter";
import { db } from "@/lib/db";
import { STATUS_CATEGORIES } from "@/lib/status-category";
import {
  CATEGORY_COLORS,
  type Ctx,
  mapUser,
  SLICE_LIMIT,
  USER_SELECT,
  type Where,
} from "./context";
import {
  AGG_SELECT,
  boardHref,
  keysOf,
  OPEN_PARAM,
  round1,
  weightOf,
} from "./issue-metrics";

export const COLUMN: Record<
  Exclude<GroupField, "label" | "statusCategory">,
  "status" | "priority" | "type" | "assigneeId" | "projectId"
> = {
  status: "status",
  priority: "priority",
  type: "type",
  assignee: "assigneeId",
  project: "projectId",
};

/** Name and color for every key an axis can have, in its natural order. */
export async function axisFor(
  ctx: Ctx,
  field: GroupField,
  keys: string[],
): Promise<Slice[]> {
  switch (field) {
    case "statusCategory":
      // Named on the client (`category_*`); colors match the status ladder.
      return STATUS_CATEGORIES.map((key) => ({
        key,
        label: "",
        color: CATEGORY_COLORS[key],
        count: 0,
      }));
    case "status":
      return ctx.statuses.map((s) => ({
        key: s.id,
        label: s.name,
        color: s.color,
        count: 0,
      }));
    case "priority":
      return [...ctx.priorities]
        .sort((a, b) => b.id - a.id)
        .map((p) => ({
          key: String(p.id),
          label: p.name,
          color: p.color,
          count: 0,
        }));
    case "type":
      return ctx.types.map((t) => ({
        key: t.id,
        label: t.name,
        color: t.color,
        count: 0,
      }));
    case "assignee": {
      const users = await db.user.findMany({
        where: { id: { in: keys.filter((k) => k !== "_none") } },
        select: USER_SELECT,
      });
      const mapped = await Promise.all(users.map(mapUser));
      return [
        ...mapped.map((user) => ({
          key: user.id,
          label: `${user.firstName} ${user.lastName}`.trim(),
          color: user.color,
          count: 0,
          user,
        })),
        { key: "_none", label: "", color: "#8a9099", count: 0, user: null },
      ];
    }
    case "project": {
      const projects = await db.project.findMany({
        where: { id: { in: keys } },
        select: { id: true, name: true, color: true },
        orderBy: { name: "asc" },
      });
      return projects.map((p) => ({
        key: p.id,
        label: p.name,
        color: p.color,
        count: 0,
      }));
    }
    case "label": {
      const labels = await db.label.findMany({
        where: { id: { in: keys } },
        select: { id: true, name: true, color: true },
      });
      return [
        ...labels.map((l) => ({
          key: l.id,
          label: l.name,
          color: l.color,
          count: 0,
        })),
        { key: "_none", label: "", color: "#8a9099", count: 0 },
      ];
    }
  }
}

/** The measure per key of one field — issues, points or hours. */
async function countsBy(
  ctx: Ctx,
  where: Where,
  field: GroupField,
  measure: Measure = "count",
): Promise<Map<string, number>> {
  if (field === "label") {
    const rows = await db.issue.findMany({ where, select: AGG_SELECT });
    const weight = weightOf(measure);
    const counts = new Map<string, number>();
    for (const row of rows)
      for (const key of keysOf(ctx, row, field))
        counts.set(key, (counts.get(key) ?? 0) + weight(row));
    return new Map([...counts].map(([k, v]) => [k, round1(v)]));
  }
  const column = field === "statusCategory" ? "status" : COLUMN[field];
  const rows = await db.issue.groupBy({
    by: [column],
    where,
    _count: { _all: true },
    _sum: { storyPoints: true, estimateHours: true },
  });
  const counts = new Map<string, number>();
  for (const row of rows) {
    const raw = String((row as Record<string, unknown>)[column] ?? "_none");
    const key =
      field === "statusCategory"
        ? (ctx.statusById.get(raw)?.category ?? "backlog")
        : raw;
    const value =
      measure === "storyPoints"
        ? (row._sum.storyPoints ?? 0)
        : measure === "estimate"
          ? (row._sum.estimateHours ?? 0)
          : row._count._all;
    counts.set(key, round1((counts.get(key) ?? 0) + value));
  }
  return counts;
}

/** Ladder fields keep their order; people, projects and labels go by size. */
export const LADDER = new Set<GroupField>([
  "status",
  "statusCategory",
  "priority",
  "type",
]);

/** Board params for one value of a field — `null` for "everything else". */
export async function sliceParams(
  ctx: Ctx,
  field: GroupField,
  key: string,
): Promise<[string, string][] | null> {
  if (key === "_other") return null;
  if (key === "_none") {
    return field === "assignee"
      ? [["assignee.empty", "1"]]
      : field === "label"
        ? [["label.empty", "1"]]
        : null;
  }
  const lookups = await ctx.slugs();
  switch (field) {
    case "statusCategory":
      return [["statusCategory", key]];
    case "status":
      return [["status", key]];
    case "type":
      return [["type", key]];
    case "priority": {
      const p = lookups.priorities.find((x) => String(x.id) === key);
      return p ? [["priority", p.key]] : null;
    }
    case "assignee": {
      const m = lookups.members.find((x) => x.id === key);
      return m ? [["assignee", m.handle]] : null;
    }
    case "label": {
      const l = lookups.labels.find((x) => x.id === key);
      return l ? [["label", l.slug]] : null;
    }
    case "project": {
      const p = lookups.projects?.find((x) => x.id === key);
      return p ? [["project", p.slug]] : null;
    }
  }
}

export async function distribution(
  ctx: Ctx,
  where: Where,
  field: GroupField,
  openOnly: boolean,
  own: IssueFilter | undefined,
  measure: Measure,
): Promise<WidgetData> {
  const scoped = openOnly
    ? { AND: [where, { status: { notIn: ctx.closed } }] }
    : where;
  const counts = await countsBy(ctx, scoped, field, measure);
  const axis = await axisFor(ctx, field, [...counts.keys()]);
  let slices = axis
    .map((slice) => ({ ...slice, count: counts.get(slice.key) ?? 0 }))
    .filter((slice) => slice.count > 0);
  if (!LADDER.has(field)) slices.sort((a, b) => b.count - a.count);
  const total = round1([...counts.values()].reduce((a, b) => a + b, 0));
  if (slices.length > SLICE_LIMIT) {
    const rest = slices.slice(SLICE_LIMIT - 1);
    slices = [
      ...slices.slice(0, SLICE_LIMIT - 1),
      {
        key: "_other",
        label: "",
        color: "#8a9099",
        count: round1(rest.reduce((a, b) => a + b.count, 0)),
      },
    ];
  }
  // Each part opens the board filtered to its value.
  const withHrefs = await Promise.all(
    slices.map(async (slice) => {
      const params = await sliceParams(ctx, field, slice.key);
      return {
        ...slice,
        href: params
          ? await boardHref(ctx, own, [
              ...(openOnly ? [OPEN_PARAM] : []),
              ...params,
            ])
          : null,
      };
    }),
  );
  return { type: "distribution", slices: withHrefs, total };
}
