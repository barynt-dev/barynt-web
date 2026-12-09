import type { IssueFilter } from "@/features/issues/filters/filter";
import type { WidgetAccent } from "@/features/widgets/appearance";
import type { WidgetType } from "./catalog";
import type { ChartLabels, Widget, WidgetSize } from "./config";

// ─── Elements ────────────────────────────────────────────────────────────────
//
// Every kind has one fixed main part (the number, the ring, the bars …) and
// a set of elements around it that can be added, ordered and removed —
// some with a small value of their own (a goal, a second filter, a count).
export const ELEMENT_KINDS = [
  // Chart labels — what used to be the three switches.
  "legend",
  "axes",
  "values",
  // Number
  "trend",
  "spark",
  "goal",
  "second",
  "miniList",
  "link",
  // Progress
  "breakdown",
  "deadline",
  "forecast",
  // Distribution
  "total",
  "percent",
  "topN",
  // Time series
  "average",
  "goalLine",
  "cumulative",
  "previous",
  "sumRow",
  // Matrix
  "rowTotals",
  "colTotals",
  "heatmap",
  "rowPercent",
  // Issue list: its columns, and how many rows
  "rows",
  "col_status",
  "col_assignee",
  "col_priority",
  "col_dueDate",
  "col_updated",
  "col_labels",
  "col_storyPoints",
] as const;

export type ElementKind = (typeof ELEMENT_KINDS)[number];

/** How an element draws — the choices `ELEMENT_OPTIONS` offers per kind. */
export const ELEMENT_STYLES = [
  "abs",
  "pct",
  "line",
  "area",
  "bars",
  "ring",
  "bar",
  "number",
  "percent",
  "both",
  "dashed",
  "top",
  "bottom",
  "all",
  "row",
  "date",
  "relative",
  "only",
  "beside",
] as const;

export type ElementStyle = (typeof ELEMENT_STYLES)[number];

export const ELEMENT_SORTS = ["priority", "updated", "dueDate"] as const;

export type ElementSort = (typeof ELEMENT_SORTS)[number];

/** "Ab Größe sichtbar": the smallest size an element shows in. */
export const ELEMENT_MIN_SIZES = ["S", "M", "L", "XL"] as const;

export type ElementMinSize = (typeof ELEMENT_MIN_SIZES)[number];

export interface WidgetElement {
  id: string;
  kind: ElementKind;
  /** goal, goalLine, topN, miniList, rows: a number; forecast: weeks. */
  value?: number;
  /** deadline: a day, `YYYY-MM-DD`. */
  date?: string;
  /** second: the extra condition the second number counts. */
  filter?: IssueFilter;
  /** Its own words — "dringend", "Release 2.4", the link's text. */
  label?: string;
  style?: ElementStyle;
  /** trend: colors turned round; topN: "Other" left out; average: labeled. */
  flag?: boolean;
  /** miniList: which issues come first. */
  sort?: ElementSort;
  color?: WidgetAccent;
  minSize?: ElementMinSize;
}

/** One setting of an element, as the editor shows it. */
export type ElementOption =
  | { key: "value"; min: number; max: number }
  | { key: "date" }
  | { key: "filter" }
  | { key: "label" }
  | { key: "style"; choices: readonly ElementStyle[] }
  | { key: "flag" }
  | { key: "sort" }
  | { key: "color" }
  | { key: "weeks" };

interface ElementDef {
  kind: ElementKind;
  icon: string;
  /** The starting value of `value`. */
  initial?: number;
}

const el = (kind: ElementKind, icon: string, initial?: number): ElementDef => ({
  kind,
  icon,
  initial,
});

const CHART_LABELS = [
  el("legend", "lucide:list"),
  el("axes", "lucide:move-horizontal"),
  el("values", "lucide:hash"),
];

/** What each kind can add, in the menu's order. */
export const ELEMENTS: Partial<Record<WidgetType, ElementDef[]>> = {
  kpi: [
    el("trend", "lucide:trending-up"),
    el("spark", "lucide:activity"),
    el("goal", "lucide:target", 20),
    el("second", "lucide:split"),
    el("miniList", "lucide:list", 3),
    el("link", "lucide:arrow-right"),
  ],
  progress: [
    el("breakdown", "lucide:chart-bar-stacked"),
    el("deadline", "lucide:calendar"),
    el("forecast", "lucide:telescope"),
    el("second", "lucide:split"),
  ],
  distribution: [
    el("legend", "lucide:list"),
    el("values", "lucide:hash"),
    el("total", "lucide:sigma"),
    el("percent", "lucide:percent"),
    el("topN", "lucide:list-ordered", 5),
  ],
  flow: [
    ...CHART_LABELS,
    el("average", "lucide:minus"),
    el("goalLine", "lucide:target", 10),
    el("cumulative", "lucide:trending-up"),
    el("previous", "lucide:history"),
    el("sumRow", "lucide:sigma"),
  ],
  matrix: [
    el("axes", "lucide:move-horizontal"),
    el("values", "lucide:hash"),
    el("heatmap", "lucide:grid-3x3"),
    el("rowTotals", "lucide:sigma"),
    el("colTotals", "lucide:sigma"),
    el("rowPercent", "lucide:percent"),
  ],
  issues: [
    el("rows", "lucide:rows-3", 8),
    el("col_status", "lucide:circle-dot"),
    el("col_assignee", "lucide:user"),
    el("col_priority", "lucide:signal-high"),
    el("col_dueDate", "lucide:calendar"),
    el("col_updated", "lucide:clock"),
    el("col_labels", "lucide:tag"),
    el("col_storyPoints", "lucide:gauge"),
    el("link", "lucide:arrow-right"),
  ],
  burnup: CHART_LABELS,
  cycle: CHART_LABELS,
  cfd: CHART_LABELS,
  timeInStatus: CHART_LABELS.filter((e) => e.kind !== "legend"),
  age: CHART_LABELS.filter((e) => e.kind !== "legend"),
  workload: CHART_LABELS,
};

/**
 * What each element can set, per widget kind (the same element may set
 * different things in different kinds — a link's text, the second number).
 * Every element also has "Ab Größe sichtbar" (`minSize`).
 */
const SECOND_OPTIONS: ElementOption[] = [
  { key: "label" },
  { key: "filter" },
  { key: "style", choices: ["number", "percent", "both"] },
];

const ELEMENT_OPTIONS: Partial<
  Record<WidgetType, Partial<Record<ElementKind, ElementOption[]>>>
> = {
  kpi: {
    trend: [{ key: "style", choices: ["abs", "pct"] }, { key: "flag" }],
    spark: [{ key: "style", choices: ["line", "area", "bars"] }],
    goal: [
      { key: "value", min: 1, max: 1_000_000 },
      { key: "style", choices: ["ring", "bar"] },
    ],
    second: SECOND_OPTIONS,
    miniList: [{ key: "value", min: 1, max: 10 }, { key: "sort" }],
    link: [{ key: "label" }],
  },
  progress: {
    deadline: [{ key: "date" }, { key: "label" }],
    forecast: [{ key: "weeks" }],
    second: SECOND_OPTIONS,
  },
  distribution: {
    total: [{ key: "label" }],
    percent: [{ key: "style", choices: ["only", "beside"] }],
    topN: [{ key: "value", min: 1, max: 20 }, { key: "flag" }],
  },
  flow: {
    legend: [{ key: "style", choices: ["top", "bottom"] }],
    average: [{ key: "flag" }],
    goalLine: [
      { key: "value", min: 0, max: 1_000_000 },
      { key: "label" },
      { key: "color" },
    ],
    previous: [{ key: "style", choices: ["dashed", "bars"] }],
    sumRow: [{ key: "label" }],
  },
  matrix: {
    heatmap: [{ key: "style", choices: ["all", "row"] }],
    rowTotals: [{ key: "label" }],
    colTotals: [{ key: "label" }],
  },
  issues: {
    rows: [{ key: "value", min: 1, max: 30 }],
    col_dueDate: [{ key: "style", choices: ["date", "relative"] }],
    link: [{ key: "label" }],
  },
};

/** The settings of an element in a kind — empty when it has none. */
export function elementOptions(
  type: WidgetType,
  kind: ElementKind,
): ElementOption[] {
  return ELEMENT_OPTIONS[type]?.[kind] ?? [];
}

export const MIN_SIZE_RANK: Record<WidgetSize, number> = {
  S: 0,
  M: 1,
  W: 1,
  L: 2,
  T: 3,
  XL: 3,
};

const MIN_SIZE_NEED: Record<ElementMinSize, number> = {
  S: 0,
  M: 1,
  L: 2,
  XL: 3,
};

/**
 * The smallest size an element can be drawn in at all — below it there's
 * no room (a spark next to the number needs two columns, a mini list a
 * second row). Matches what the widget's CSS hides (`noS` → M, `noShort`
 * → L); an element's own `minSize` can only raise it.
 */
const NATURAL_MIN: Partial<
  Record<WidgetType, Partial<Record<ElementKind, ElementMinSize>>>
> = {
  kpi: { spark: "M", second: "L", miniList: "L", link: "L" },
  progress: { deadline: "L", forecast: "L", second: "L" },
  distribution: { legend: "M" },
  flow: { legend: "L", axes: "L" },
  issues: {
    rows: "M",
    link: "M",
    col_status: "M",
    col_assignee: "M",
    col_priority: "M",
    col_dueDate: "M",
    col_updated: "M",
    col_labels: "M",
    col_storyPoints: "M",
  },
  burnup: { legend: "L", axes: "L", values: "L" },
  cfd: { legend: "L", axes: "L" },
  cycle: { legend: "L", axes: "L", values: "L" },
  workload: { legend: "L" },
};

/** The smallest size an element can show in — by nature, or by choice. */
export function minSizeOf(
  type: WidgetType,
  element: Pick<WidgetElement, "kind" | "minSize">,
): ElementMinSize {
  const natural = NATURAL_MIN[type]?.[element.kind] ?? "S";
  const own = element.minSize ?? "S";
  return MIN_SIZE_NEED[own] > MIN_SIZE_NEED[natural] ? own : natural;
}

/** The sizes "Ab Größe sichtbar" offers — from the element's natural
 *  smallest size up. */
export function minSizeChoices(
  type: WidgetType,
  kind: ElementKind,
): ElementMinSize[] {
  const natural = MIN_SIZE_NEED[NATURAL_MIN[type]?.[kind] ?? "S"];
  return ELEMENT_MIN_SIZES.filter((s) => MIN_SIZE_NEED[s] >= natural);
}

/** Whether an element shows in a widget size. */
export function fitsSize(
  type: WidgetType,
  element: Pick<WidgetElement, "kind" | "minSize">,
  size: WidgetSize,
): boolean {
  return MIN_SIZE_RANK[size] >= MIN_SIZE_NEED[minSizeOf(type, element)];
}

/** The elements a widget draws — its own, minus those too big for it. */
export function shownElements(widget: Widget): WidgetElement[] {
  return elementsOf(widget).filter((e) =>
    fitsSize(widget.type, e, widget.size),
  );
}

/** The element of a kind, if the widget draws it in its size. */
export function shownElement(
  widget: Widget,
  kind: ElementKind,
): WidgetElement | undefined {
  return shownElements(widget).find((e) => e.kind === kind);
}

/**
 * Elements that are blocks of their own and sit in the widget in the order
 * they're listed. The rest change the main part (a goal ring, the chart's
 * axes, the heatmap) and have no place to move to.
 */
const PLACED: Partial<Record<WidgetType, ElementKind[]>> = {
  kpi: ["trend", "spark", "second", "miniList", "link"],
  progress: ["deadline", "forecast", "second"],
  flow: ["legend", "sumRow"],
  issues: [
    "col_status",
    "col_assignee",
    "col_priority",
    "col_dueDate",
    "col_updated",
    "col_labels",
    "col_storyPoints",
  ],
};

/** Whether an element can be moved — a block of its own (`PLACED`). */
export function isPlaced(type: WidgetType, kind: ElementKind): boolean {
  return PLACED[type]?.includes(kind) ?? false;
}

/** What a kind shows before anyone touches its elements — today's look. */
const DEFAULT_ELEMENTS: Partial<Record<WidgetType, ElementKind[]>> = {
  kpi: ["trend", "spark"],
  progress: ["breakdown"],
  distribution: ["legend", "values", "total"],
  flow: ["legend", "axes", "values"],
  matrix: ["axes", "values", "heatmap"],
  issues: ["col_updated"],
  burnup: ["legend", "axes", "values"],
  cycle: ["legend", "axes", "values"],
  cfd: ["legend", "axes"],
  timeInStatus: ["axes", "values"],
  age: ["axes", "values"],
  workload: ["legend", "axes", "values"],
};

export function elementDef(type: WidgetType, kind: ElementKind) {
  return ELEMENTS[type]?.find((d) => d.kind === kind);
}

/** A widget's elements — its own, or the defaults (honoring the older
 *  label switches). Elements a kind doesn't offer drop out. */
export function elementsOf(widget: Widget): WidgetElement[] {
  const offered = ELEMENTS[widget.type] ?? [];
  if (widget.config.elements) {
    return widget.config.elements.filter((e) =>
      offered.some((d) => d.kind === e.kind),
    );
  }
  const labels = widget.config.labels;
  // A list sorted by due date showed its due dates before there were columns.
  const defaults =
    widget.type === "issues" && widget.config.sort === "dueDate"
      ? (["col_dueDate"] as ElementKind[])
      : (DEFAULT_ELEMENTS[widget.type] ?? []);
  return defaults
    .filter(
      (kind) =>
        !labels ||
        !(kind === "legend" || kind === "axes" || kind === "values") ||
        labels[kind],
    )
    .map((kind) => ({
      id: kind,
      kind,
      ...(elementDef(widget.type, kind)?.initial !== undefined && {
        value: elementDef(widget.type, kind)?.initial,
      }),
    }));
}

/** The element of a kind, if the widget has it. */
export function elementOf(
  widget: Widget,
  kind: ElementKind,
): WidgetElement | undefined {
  return elementsOf(widget).find((e) => e.kind === kind);
}

/** The labels a chart shows — stored or the default. */
export function labelsOf(widget: Widget): ChartLabels {
  // Legend, axes and values are elements now — read through them.
  const kinds = new Set(shownElements(widget).map((e) => e.kind));
  return {
    legend: kinds.has("legend"),
    axes: kinds.has("axes"),
    values: kinds.has("values"),
  };
}
