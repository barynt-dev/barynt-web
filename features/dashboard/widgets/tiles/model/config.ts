import type { IssueFilter } from "@/features/issues/filters/filter";
import { VIEW_ICONS, type ViewIcon } from "@/features/views/icons";
import {
  PAINTED_BACKGROUNDS,
  type PartColor,
} from "@/features/widgets/appearance";
import type { WidgetBlock } from "./builder";
import type { WidgetType } from "./catalog";
import type { WidgetElement } from "./elements";

// ─── Dashboard widgets (BARY-169) ───────────────────────────────────────────
//
// Dependency-free: no DB, no `server-only`, no React. The server reads it to
// know what to compute, the UI to render and offer, the actions to validate.
//
// Widgets work like the ones on iOS and macOS: a few **fixed sizes** on a
// square grid instead of free resizing. A bigger size shows more, it doesn't
// just scale — and every kind only offers the sizes it looks good in. The
// grid is 8 columns on a desktop, 4 on a tablet and 2 on a phone; the order
// is the same everywhere and gaps fill themselves, so nobody keeps three
// layouts.

/** The sizes, small to large. `T` ("tall") is the narrow, high one; `W`
 *  ("wide") takes the whole row, one unit high — only the shortcuts have it. */
export const WIDGET_SIZES = ["S", "M", "L", "T", "XL", "W"] as const;

export type WidgetSize = (typeof WIDGET_SIZES)[number];

/** Columns × rows each size takes on the grid. On a phone (2 columns) an
 *  `XL` is drawn as an `L` — see `dashboard.module.scss`. */
export const SIZE_SPAN: Record<WidgetSize, { cols: number; rows: number }> = {
  S: { cols: 1, rows: 1 },
  M: { cols: 2, rows: 1 },
  L: { cols: 2, rows: 2 },
  T: { cols: 2, rows: 4 },
  XL: { cols: 4, rows: 2 },
  /** Every column of the grid, whatever their number. */
  W: { cols: 8, rows: 1 },
};

/** What a number widget counts. */
export const KPI_METRICS = [
  "open",
  "inProgress",
  "inReview",
  "created",
  "closed",
  "overdue",
  "dueSoon",
  "unassigned",
  "urgent",
  "cycleTime",
  "total",
] as const;

export type KpiMetric = (typeof KPI_METRICS)[number];

/** Whether more of a metric is good news (green trend) or bad (red). */
export const METRIC_MORE_IS_GOOD: Record<KpiMetric, boolean> = {
  open: false,
  inProgress: true,
  inReview: true,
  created: true,
  closed: true,
  overdue: false,
  dueSoon: false,
  unassigned: false,
  urgent: false,
  cycleTime: false,
  total: true,
};

/** What a distribution or a matrix axis groups by. Labels only for the
 *  distribution — an issue with three labels would count three times in a
 *  matrix cell. */
export const GROUP_FIELDS = [
  "status",
  "statusCategory",
  "priority",
  "type",
  "assignee",
  "label",
  "project",
] as const;

export type BuiltinGroupField = (typeof GROUP_FIELDS)[number];

/** A custom field as a grouping or a measure: `cf:<fieldId>` (BARY-197),
 *  the same form a filter rule names it by. Groupings take a field with a
 *  list of answers — a choice, a person, a yes/no; a multi-choice, like
 *  labels, not as a matrix axis. Measures take a number field. */
export type CustomWidgetField = `cf:${string}`;
export type GroupField = BuiltinGroupField | CustomWidgetField;

export const CUSTOM_FIELD_REF = /^cf:[A-Za-z0-9_-]{1,100}$/;

export function isCustomWidgetField(
  value: string | undefined,
): value is CustomWidgetField {
  return value !== undefined && CUSTOM_FIELD_REF.test(value);
}

/** The custom fields a grouping can be by: a choice, several, a person, a
 *  yes/no. */
export function isGroupableCustomField(field: { type: string }): boolean {
  return ["SELECT", "MULTI_SELECT", "USER", "CHECKBOX"].includes(field.type);
}

/** …and the ones a matrix axis can be — not a multi-choice, which would
 *  count an issue in several cells. */
export function isMatrixCustomField(field: { type: string }): boolean {
  return isGroupableCustomField(field) && field.type !== "MULTI_SELECT";
}

export const MATRIX_FIELDS: GroupField[] = [
  "status",
  "priority",
  "type",
  "assignee",
  "project",
];

/** Where a shortcut tile can lead. Which ones a dashboard offers depends on
 *  the place (project or workspace) and the viewer's permissions. */
export const SHORTCUT_KEYS = [
  "board",
  "list",
  "myIssues",
  "createdByMe",
  "inbox",
  "workspaceDashboard",
  "projects",
  "views",
  "teams",
  "members",
  "roles",
  "labels",
  "fields",
  "invitations",
  "activity",
  "webhooks",
  "settings",
  "notifications",
  "account",
] as const;

export type ShortcutKey = (typeof SHORTCUT_KEYS)[number];

/**
 * An external link among the shortcut tiles (BARY-182) — its own name, an
 * address outside the app, and the same icons a view can carry. Without
 * one it shows a plain link icon.
 */
export const LINK_ICONS = VIEW_ICONS;

export type LinkIcon = ViewIcon;

export const LINK_ICON_DEFAULT = "lucide:link";

export interface ShortcutLink {
  id: string;
  label: string;
  url: string;
  icon?: LinkIcon;
}

/** A tile in the chosen order: a place in the app, or `link:<id>`. */
export type ShortcutChoice = ShortcutKey | `link:${string}`;

export const linkKey = (id: string): ShortcutChoice => `link:${id}`;

export const EMBED_KINDS = ["website", "image"] as const;

export type EmbedKind = (typeof EMBED_KINDS)[number];

export const EMBED_FITS = ["cover", "contain"] as const;

export type EmbedFit = (typeof EMBED_FITS)[number];

export const EMBED_REFRESH = [1, 5, 15] as const;

export type EmbedRefresh = (typeof EMBED_REFRESH)[number];

export const ISSUE_SORTS = [
  "updated",
  "created",
  "dueDate",
  "priority",
] as const;

export type IssueSort = (typeof ISSUE_SORTS)[number];

/** "Needs attention" can also order by why an issue needs it, "Age" by how
 *  old — each its own default, the order it always had (BARY-182). */
export const ATTENTION_SORTS = ["urgency", ...ISSUE_SORTS] as const;

/** Whose issues "Needs attention" lists (BARY-346): those that concern the
 *  person looking (the default), or every one the dashboard covers. */
export const ATTENTION_AUDIENCES = ["relevant", "all"] as const;

export type AttentionAudience = (typeof ATTENTION_AUDIENCES)[number];

export const AGE_SORTS = ["oldest", ...ISSUE_SORTS] as const;

export const WIDGET_SORTS = ["urgency", "oldest", ...ISSUE_SORTS] as const;

export type WidgetSort = (typeof WIDGET_SORTS)[number];

/** What a widget adds up (BARY-170): issues, or their story points or
 *  estimated hours. Custom number fields join here later (BARY-129). */
export const MEASURES = ["count", "storyPoints", "estimate"] as const;

export type Measure = (typeof MEASURES)[number] | CustomWidgetField;

/** The time axis of a time series: created and closed side by side (the
 *  classic), or one date alone — created, closed or due. */
export const TIME_BY = ["createdClosed", "created", "closed", "due"] as const;

export type TimeBy = (typeof TIME_BY)[number];

/** How a time series draws. */
export const SERIES_CHARTS = ["bars", "stacked", "line"] as const;

export type SeriesChart = (typeof SERIES_CHARTS)[number];

/** How a distribution draws: a ring with a legend, bars, or a table. */
export const DISTRIBUTION_CHARTS = ["ring", "bars", "table"] as const;

export type DistributionChart = (typeof DISTRIBUTION_CHARTS)[number];

/** The four backgrounds, each in the widget's accent. `fill` only where the
 *  content has no colors of its own (`WidgetDef.fill`). */
export const BACKGROUNDS = ["plain", ...PAINTED_BACKGROUNDS] as const;

export type WidgetBackground = (typeof BACKGROUNDS)[number];

export interface ChartLabels {
  legend: boolean;
  axes: boolean;
  values: boolean;
}

/** Legend and axes on; values (numbers on bars and cells) too — a chart
 *  without its numbers answers "roughly" where people ask "how many". */
export const DEFAULT_LABELS: ChartLabels = {
  legend: true,
  axes: true,
  values: true,
};

export interface WidgetConfig {
  /** Own title; empty means the kind's (or the metric's) name. */
  title?: string;
  /** The widget's own filter, on top of the dashboard's. */
  filter?: IssueFilter;
  metric?: KpiMetric;
  groupBy?: GroupField;
  /** The matrix's second axis (columns). */
  groupBy2?: GroupField;
  chart?: DistributionChart;
  /** What is added up — issues by default. */
  measure?: Measure;
  /** Time series: which date, and split by what. */
  timeBy?: TimeBy;
  splitBy?: GroupField;
  seriesChart?: SeriesChart;
  /** Only issues that are still open. */
  openOnly?: boolean;
  sort?: WidgetSort;
  /** "Needs attention": only what concerns me (unset) or everything. */
  audience?: AttentionAudience;
  labels?: ChartLabels;
  background?: WidgetBackground;
  accent?: PartColor;
  /** The background in a colour of its own, instead of `accent`. */
  backgroundColor?: PartColor;
  /** Where a gradient ends, instead of the plain surface. */
  gradientColor?: PartColor;
  /** How strong the background is, in percent; unset is full. */
  backgroundOpacity?: number;
  /** The strength of the gradient's second colour, in percent. */
  gradientOpacity?: number;
  /** Single parts in a colour of their own, instead of following `accent`:
   *  the header's name and icon, and the content's text. */
  titleColor?: PartColor;
  iconColor?: PartColor;
  textColor?: PartColor;
  /** The note's text. */
  text?: string;
  /** The widget's building blocks beyond its main part, in order
   *  (BARY-170). Unset: the kind's defaults. */
  elements?: WidgetElement[];
  /** The shortcut tiles shown, in order; unset means every one offered. */
  shortcuts?: ShortcutChoice[];
  /** External links among the shortcut tiles (BARY-182). */
  links?: ShortcutLink[];
  /** Embed (BARY-183): a website in a frame, or an image. */
  embedKind?: EmbedKind;
  /** Embed: the address — always `https://` (`normalizeEmbedUrl`). */
  url?: string;
  /** Embed, image: fill the widget or show it whole. */
  fit?: EmbedFit;
  /** Embed, website: reload every so many minutes; unset: never. */
  refresh?: EmbedRefresh;
  /** A custom widget's building blocks, top to bottom (`blocks` kind). */
  blocks?: WidgetBlock[];
  /** Burnup: done against everything, or what's left counting down. */
  burn?: BurnView;
  /** Burndown: the day it should reach zero, `YYYY-MM-DD`. */
  targetDate?: string;
  /** Cycle widget: first start → done, or created → done. */
  cycleBy?: CycleBy;
  /** Cycle widget: each issue as a dot, or how many took how long. */
  cycleView?: CycleView;
  /** Cumulative flow and time in status: by category or by status. */
  flowBy?: FlowBy;
  /** Cumulative flow: leave out the done band (it only ever grows). */
  hideDone?: boolean;
}

export const BURN_VIEWS = ["up", "down"] as const;

export type BurnView = (typeof BURN_VIEWS)[number];

export const CYCLE_BY = ["cycle", "lead"] as const;

export type CycleBy = (typeof CYCLE_BY)[number];

export const CYCLE_VIEWS = ["points", "histogram"] as const;

export type CycleView = (typeof CYCLE_VIEWS)[number];

export const FLOW_BY = ["category", "status"] as const;

export type FlowBy = (typeof FLOW_BY)[number];

/** A page of a note — its text is private to whoever wrote it
 *  (`DashboardNote`), never part of the layout. */
export interface NotePage {
  id: string;
  /** The page as a ProseMirror document — formatted as it's typed. */
  doc?: unknown;
  /** Older plain/Markdown text, read once into `doc`. */
  text?: string;
}

export interface Widget {
  /** Stable within a dashboard — the React key and the data map's key. */
  id: string;
  type: WidgetType;
  size: WidgetSize;
  config: WidgetConfig;
}

/**
 * The shortcut tiles a widget shows: the chosen ones in their order, from
 * what the place offers. A choice the viewer can't reach (no permission,
 * a workspace-only target on a project) simply drops out.
 */
export function pickShortcuts<T extends { key: string; default: boolean }>(
  offered: T[],
  chosen: readonly string[] | undefined,
): T[] {
  // Nothing chosen yet: the tiles shown by default; the rest wait in the
  // settings to be switched on.
  if (!chosen) return offered.filter((item) => item.default);
  return chosen.flatMap((key) => offered.filter((item) => item.key === key));
}
