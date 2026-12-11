import { z } from "zod";
import { PART_COLORS } from "@/features/widgets/appearance";
import { normalizeEmbedUrl, normalizeLinkUrl } from "@/lib/richtext/link";

interface IssueWidgetDefinition {
  icon: string;
  source: "issue" | "custom";
  wide?: boolean;
  retired?: boolean;
}

const addedWidgets = {
  blockers: { icon: "lucide:octagon-alert", source: "issue", wide: true },
  parent: { icon: "lucide:corner-left-up", source: "issue", wide: true },
  progress: { icon: "lucide:chart-pie", source: "issue" },
  countdown: { icon: "lucide:hourglass", source: "issue" },
  statusTime: { icon: "lucide:timer", source: "issue" },
  people: { icon: "lucide:users", source: "issue" },
  watchers: { icon: "lucide:eye", source: "issue" },
  family: { icon: "lucide:git-fork", source: "issue", wide: true },
  notice: {
    icon: "lucide:message-square-warning",
    source: "custom",
    wide: true,
  },
  note: { icon: "lucide:sticky-note", source: "custom", retired: true },
  issues: { icon: "lucide:list", source: "custom" },
  links: { icon: "lucide:link-2", source: "custom" },
  embed: { icon: "lucide:app-window", source: "custom", wide: true },
  kpi: { icon: "lucide:gauge", source: "custom" },
} satisfies Record<string, IssueWidgetDefinition>;

type AddedKind = keyof typeof addedWidgets;
type KindsFrom<Source extends IssueWidgetDefinition["source"]> = {
  [Kind in AddedKind]: (typeof addedWidgets)[Kind]["source"] extends Source
    ? Kind
    : never;
}[AddedKind];

export type IssueInsight = KindsFrom<"issue">;
export type IssueCustomKind = KindsFrom<"custom">;
export type IssueCustomField = `${IssueCustomKind}-${number}`;
export type IssueInsightField = IssueInsight | `${IssueInsight}-${number}`;
export type IssueAddedField = IssueInsightField | IssueCustomField;

/** A custom field of the workspace or project as a widget of its own: a
 *  property like the status, named `cf:<fieldId>` as filters and boards
 *  name it. It shows once per layout, never numbered. */
export type IssueCustomFieldWidget = `cf:${string}`;
/** The most custom fields a layout holds. */
export const ISSUE_CUSTOM_FIELD_WIDGET_MAX = 200;

export function isIssueCustomFieldWidget(
  field: string,
): field is IssueCustomFieldWidget {
  return /^cf:[A-Za-z0-9_-]{1,100}$/.test(field);
}

export function issueCustomFieldWidget(id: string): IssueCustomFieldWidget {
  return `cf:${id}`;
}

/** The field a widget shows: `cf_123` for `cf:cf_123`. */
export function issueCustomFieldId(field: IssueCustomFieldWidget): string {
  return field.slice(3);
}

export const ISSUE_ADDED_WIDGETS: Readonly<
  Record<AddedKind, IssueWidgetDefinition>
> = addedWidgets;
const kinds = Object.keys(addedWidgets) as AddedKind[];

export const ISSUE_INSIGHTS = kinds.filter(
  (kind): kind is IssueInsight => addedWidgets[kind].source === "issue",
);
export const ISSUE_CUSTOM_KINDS = kinds.filter(
  (kind): kind is IssueCustomKind => addedWidgets[kind].source === "custom",
);
// Retired widgets remain readable and editable in saved layouts.
export const ISSUE_RETIRED_KINDS = ISSUE_CUSTOM_KINDS.filter(
  (kind) => ISSUE_ADDED_WIDGETS[kind].retired,
);

/** How many of one kind a layout takes: as many as there are numbers. */
export const ISSUE_CUSTOM_MAX = 99;

export function issueCustomKind(field: string): IssueCustomKind | undefined {
  const match = /^([a-z]+)-([1-9]\d?)$/.exec(field);
  if (!match || Number(match[2]) > ISSUE_CUSTOM_MAX) return;
  return ISSUE_CUSTOM_KINDS.find((kind) => kind === match[1]);
}

/** The insight a field stands for — `blockers`, or a further `blockers-2`. */
export function issueInsightOf(field: string): IssueInsight | undefined {
  const match = /^([a-zA-Z]+)(?:-([2-9]|[1-9]\d))?$/.exec(field);
  return ISSUE_INSIGHTS.find((insight) => insight === match?.[1]);
}

export function isIssueInsight(field: string): field is IssueInsightField {
  return !!issueInsightOf(field);
}

export function isIssueAddedField(field: string): field is IssueAddedField {
  return isIssueInsight(field) || !!issueCustomKind(field);
}

/** What an added field is, whichever number it carries. */
export function issueAddedKind(field: IssueAddedField) {
  return isIssueInsight(field)
    ? (issueInsightOf(field) as IssueInsight)
    : (issueCustomKind(field) as IssueCustomKind);
}

/** Which issues of the project a list shows, seen from the open one. */
export const ISSUE_LIST_SOURCES = [
  "labels",
  "assignee",
  "reporter",
  "type",
  "priority",
  "status",
  "project",
] as const;
export type IssueListSource = (typeof ISSUE_LIST_SOURCES)[number];
/** What an issue can share with the open one; `project` stands alone. */
export type IssueListMatch = Exclude<IssueListSource, "project">;
export const ISSUE_LIST_MATCHES = ISSUE_LIST_SOURCES.filter(
  (source): source is IssueListMatch => source !== "project",
);
/** How many issues a list shows; 6 unless chosen. */
export const ISSUE_LIST_SIZES = [3, 6, 10] as const;

/** What a list widget matches on: what it shares, all of it, or the
 *  project's latest. Older settings chose one `source`. */
export function issueListSources(
  config: IssueWidgetConfig | undefined,
): IssueListSource[] {
  const sources = config?.sources?.length
    ? config.sources
    : [config?.source ?? "labels"];
  return sources.includes("project") ? ["project"] : sources;
}

/** What a number widget counts in the issue's project. */
export const ISSUE_KPI_METRICS = [
  "open",
  "started",
  "overdue",
  "unassigned",
  "closedWeek",
] as const;
export type IssueKpiMetric = (typeof ISSUE_KPI_METRICS)[number];

export const ISSUE_EMBED_KINDS = ["website", "image"] as const;

/** How the blockers show: a card with all of them, one line each way, or a
 *  list under a heading like every other widget. */
export const ISSUE_BLOCKER_VIEWS = ["card", "banner", "list"] as const;
export type IssueBlockerView = (typeof ISSUE_BLOCKER_VIEWS)[number];

/** What the blocker banner warns about: both directions, or only that the
 *  issue itself is blocked. */
export const ISSUE_BANNER_WARNINGS = ["both", "waiting"] as const;
export type IssueBannerWarning = (typeof ISSUE_BANNER_WARNINGS)[number];

/** The room around a divider's line; `tight` unless chosen otherwise. */
export const ISSUE_DIVIDER_SPACINGS = ["tight", "normal", "wide"] as const;

/** How comments are listed: threads, a card per thread, or one timeline with
 *  the issue's changes. Whether they sit in a card is a setting of its own. */
export const ISSUE_COMMENT_VIEWS = ["threads", "cards", "timeline"] as const;
export type IssueCommentView = (typeof ISSUE_COMMENT_VIEWS)[number];

/** The list chosen. Layouts saved while it shared `view` with the card keep
 *  it there. */
export function issueCommentView(
  config: IssueWidgetConfig | undefined,
): IssueCommentView {
  return (
    config?.feed ??
    ISSUE_COMMENT_VIEWS.find((view) => view === config?.view) ??
    "threads"
  );
}

/** How the sub-issues and relations list: a row of its own each, or one
 *  framed list. Whether they sit in a card is a setting of its own. */
export const ISSUE_LIST_STYLES = ["modern", "classic"] as const;
export type IssueListStyle = (typeof ISSUE_LIST_STYLES)[number];

/** The list chosen, also where it shared `view` with the card. */
export function issueListStyle(
  config: IssueWidgetConfig | undefined,
): IssueListStyle {
  return config?.list ?? (config?.view === "table" ? "classic" : "modern");
}

/** How the labels are drawn: a soft ground, the colour itself, or a line. */
export const ISSUE_LABEL_LOOKS = ["tint", "fill", "outline"] as const;
export type IssueLabelLook = (typeof ISSUE_LABEL_LOOKS)[number];

/** The corners of a label: a pill, or a small radius. */
export const ISSUE_LABEL_SHAPES = ["round", "square"] as const;
export type IssueLabelShape = (typeof ISSUE_LABEL_SHAPES)[number];

/** How large the labels are; medium is what they always were. */
export const ISSUE_LABEL_SIZES = ["small", "medium", "large"] as const;
export type IssueLabelSize = (typeof ISSUE_LABEL_SIZES)[number];

/** What stands in front of a label's name. */
export const ISSUE_LABEL_SYMBOLS = ["none", "dot", "tag"] as const;
export type IssueLabelSymbol = (typeof ISSUE_LABEL_SYMBOLS)[number];

/** How the activity is listed: two lines each, along a line by day, or one
 *  line each. */
export const ISSUE_ACTIVITY_VIEWS = ["list", "timeline", "compact"] as const;
export type IssueActivityView = (typeof ISSUE_ACTIVITY_VIEWS)[number];

/** When a change happened: how long ago, the date, or both. */
export const ISSUE_ACTIVITY_TIMES = ["relative", "absolute", "both"] as const;
export type IssueActivityTime = (typeof ISSUE_ACTIVITY_TIMES)[number];

/** Its shape: one bar, a segment per sub-issue, or a ring. */
export const ISSUE_PROGRESS_STYLES = ["bar", "segments", "ring"] as const;
export type IssueProgressStyle = (typeof ISSUE_PROGRESS_STYLES)[number];
export const ISSUE_PROGRESS_SIZES = ["thin", "normal", "thick"] as const;
export type IssueProgressSize = (typeof ISSUE_PROGRESS_SIZES)[number];
/** The big figure: `3/5` or `60 %`. */
export const ISSUE_PROGRESS_FIGURES = ["fraction", "percent"] as const;

/** How many of a thread's replies show by themselves. */
export const ISSUE_COMMENT_REPLIES = ["collapsed", "last", "all"] as const;
export type IssueCommentReplies = (typeof ISSUE_COMMENT_REPLIES)[number];

/** How a divider's line is drawn; `solid` unless chosen otherwise. `none`
 *  leaves the room (and the heading) without a line. */
export const ISSUE_DIVIDER_LINES = [
  "solid",
  "dashed",
  "dotted",
  "double",
  "thick",
  "fade",
  "dots",
  "none",
] as const;

/** The widgets that show as a card, a banner or a list: the blockers, the
 *  issue this one belongs to, and the notices. */
export function isIssueRowWidget(field: string): boolean {
  const insight = issueInsightOf(field);
  return (
    insight === "blockers" || insight === "parent" || isIssueNoticeField(field)
  );
}

export function isIssueNoticeField(field: string): boolean {
  return issueCustomKind(field) === "notice";
}

/** The view a row widget has while none is stored: the blockers' and the
 *  parent's card; a notice is a banner, like the blockers' warning. */
export function defaultIssueRowView(field: string): IssueBlockerView {
  return isIssueNoticeField(field) ? "banner" : "card";
}

export function issueRowView(
  field: string,
  config: IssueWidgetConfig | undefined,
): IssueBlockerView {
  return (
    ISSUE_BLOCKER_VIEWS.find((view) => view === config?.view) ??
    defaultIssueRowView(field)
  );
}

/** The two looks every widget offers, apart from the title and dividers
 *  (which only arrange) and the blockers and parent (card, banner or list). */
export const ISSUE_WIDGET_VIEWS = ["standard", "card"] as const;
export type IssueWidgetView = (typeof ISSUE_WIDGET_VIEWS)[number];

/** Properties that hold one value: their card is a line of tile, name and
 *  value, and they take on the colour of that value where it has one. */
export const ISSUE_SINGLE_VALUE_FIELDS = [
  "type",
  "status",
  "priority",
  "assignee",
  "dueDate",
  "storyPoints",
  "estimateHours",
  // Shown only, never picked: no colour or symbol of their own to offer.
  "project",
  "creator",
  "created",
  "updated",
  "updatedBy",
] as const;
export type IssueSingleValueField = (typeof ISSUE_SINGLE_VALUE_FIELDS)[number];

/** A custom field holds one value too — several choices count as one. */
export function isIssueSingleValueField(
  field: string,
): field is IssueSingleValueField | IssueCustomFieldWidget {
  return (
    isIssueCustomFieldWidget(field) ||
    (ISSUE_SINGLE_VALUE_FIELDS as readonly string[]).includes(
      field.replace(/-([2-9]|[1-9]\d)$/, ""),
    )
  );
}

/** The values with a colour of their own, which the widget can take on; a
 *  due date has one only once it has passed. */
export const ISSUE_VALUE_COLOR_FIELDS = [
  "type",
  "status",
  "priority",
  "dueDate",
] as const satisfies readonly IssueSingleValueField[];

export type IssueValueColorField = (typeof ISSUE_VALUE_COLOR_FIELDS)[number];

export function hasIssueValueColor(
  field: string,
): field is IssueValueColorField {
  return (ISSUE_VALUE_COLOR_FIELDS as readonly string[]).includes(field);
}

/** The values with a symbol of their own (the type's, the status', the
 *  priority's, the assignee's avatar), which a card can show large in its
 *  tile instead of the field's. */
export const ISSUE_VALUE_ICON_FIELDS = [
  "type",
  "status",
  "priority",
  "assignee",
] as const satisfies readonly IssueSingleValueField[];
export type IssueValueIconField = (typeof ISSUE_VALUE_ICON_FIELDS)[number];

export function hasIssueValueIcon(field: string): field is IssueValueIconField {
  return (ISSUE_VALUE_ICON_FIELDS as readonly string[]).includes(field);
}

/** Whether a widget offers standard and card. */
export function hasIssueWidgetView(field: string): boolean {
  return (
    field !== "title" &&
    !field.startsWith("divider-") &&
    !isIssueRowWidget(field)
  );
}

/** The widgets that draw their card themselves, with what they hold in its
 *  head; every other one gets the plain card around its content. */
const OWN_CARD_FIELDS = [
  "comments",
  "labels",
  "description",
  "subIssues",
  "relations",
  "attachments",
];

/** `description-2` is the description once more. */
const stem = (field: string) => field.replace(/-([2-9]|[1-9]\d)$/, "");

export function hasOwnIssueCard(field: string): boolean {
  return isIssueRowWidget(field) || OWN_CARD_FIELDS.includes(stem(field));
}

/** Whether a widget draws a card (or banner), which then takes its
 *  background: the blockers and the parent unless set to a list; every other
 *  widget with standard and card only when set to a card. */
export function isIssueCardWidget(
  field: string,
  config: IssueWidgetConfig | undefined,
): boolean {
  if (isIssueRowWidget(field)) return config?.view !== "list";
  return hasIssueWidgetView(field) && config?.view === "card";
}

export const ISSUE_NOTE_MAX = 2000;
/** A note's look: plain text, a hint with a symbol, or a quote. */
export const ISSUE_NOTE_STYLES = ["plain", "callout", "quote"] as const;
export const ISSUE_NOTE_SIZES = ["small", "normal", "large"] as const;
/** The symbols a hint can carry; the first is the default. */
export const ISSUE_NOTE_ICONS = [
  "lucide:info",
  "lucide:lightbulb",
  "lucide:triangle-alert",
  "lucide:circle-check",
  "lucide:pin",
  "lucide:book-open",
] as const;
export const ISSUE_LINKS_MAX = 12;

/** How the links list: tiles in a grid, rows under each other, or small
 *  chips in one flowing line. */
export const ISSUE_LINK_STYLES = ["tiles", "list", "chips"] as const;
export type IssueLinkStyle = (typeof ISSUE_LINK_STYLES)[number];

const issueLinksConfig = z.object({
  /** The links' look (`tiles` unless chosen), without the sites' icons, and
   *  with the address under the name. */
  linkStyle: z.enum(["list", "chips"]).optional().catch(undefined),
  noFavicon: z.literal(true).optional().catch(undefined),
  linkHost: z.literal(true).optional().catch(undefined),
  links: z
    .array(
      z.object({
        label: z.string().max(60),
        // Stored addresses reach other people: only plain web ones.
        url: z
          .string()
          .max(2000)
          .refine((url) => normalizeLinkUrl(url) === url),
      }),
    )
    .max(ISSUE_LINKS_MAX)
    .optional()
    .catch(undefined),
});

export type IssueLinksConfig = z.infer<typeof issueLinksConfig>;

/** The symbols a notice can carry: a hint's, and one for each tone. */
export const ISSUE_NOTICE_ICONS = [
  ...ISSUE_NOTE_ICONS,
  "lucide:octagon-alert",
  "lucide:sticky-note",
  "lucide:megaphone",
  "lucide:clock",
] as const;

/** What a notice says: the tone gives it its colour and symbol. */
export const ISSUE_NOTICE_TONES = [
  "info",
  "warning",
  "danger",
  "success",
  "neutral",
] as const;
export type IssueNoticeTone = (typeof ISSUE_NOTICE_TONES)[number];

/** What each tone leads with when no symbol is chosen. */
export const NOTICE_TONE_ICONS: Record<
  IssueNoticeTone,
  (typeof ISSUE_NOTICE_ICONS)[number]
> = {
  info: "lucide:info",
  warning: "lucide:triangle-alert",
  danger: "lucide:octagon-alert",
  success: "lucide:circle-check",
  neutral: "lucide:sticky-note",
};

export const ISSUE_NOTICE_HEADLINE_MAX = 80;
export const ISSUE_NOTICE_BUTTON_MAX = 40;

/** What a notice can ask of an issue before it shows. The first group takes
 *  values (any of them is enough), the second are plain yes-or-no facts. */
export const ISSUE_NOTICE_VALUE_RULES = [
  "status",
  "priority",
  "type",
  "assignee",
  "reporter",
  "label",
] as const;
export const ISSUE_NOTICE_FLAG_RULES = [
  "overdue",
  "dueSoon",
  "noDueDate",
  "unassigned",
  "blocked",
  "isSubIssue",
  "hasSubIssues",
  "noDescription",
  "noEstimate",
] as const;
export const ISSUE_NOTICE_RULES = [
  ...ISSUE_NOTICE_VALUE_RULES,
  ...ISSUE_NOTICE_FLAG_RULES,
] as const;
export type IssueNoticeRuleKind = (typeof ISSUE_NOTICE_RULES)[number];
export const ISSUE_NOTICE_RULES_MAX = 6;
export const ISSUE_NOTICE_VALUES_MAX = 20;

export function isIssueNoticeValueRule(
  kind: IssueNoticeRuleKind,
): kind is (typeof ISSUE_NOTICE_VALUE_RULES)[number] {
  return (ISSUE_NOTICE_VALUE_RULES as readonly string[]).includes(kind);
}

export const issueNoticeRuleSchema = z.object({
  field: z.enum(ISSUE_NOTICE_RULES),
  /** Ids (priorities as their number); `none` stands for nobody. */
  values: z
    .array(z.string().max(60))
    .max(ISSUE_NOTICE_VALUES_MAX)
    .optional()
    .catch(undefined),
  /** The rule holds where the issue does *not* match. */
  not: z.literal(true).optional().catch(undefined),
});
export type IssueNoticeRule = z.infer<typeof issueNoticeRuleSchema>;

/** When a widget shows: always (unset), only with something to show, or only
 *  without — as the filter's "is empty" and "is not empty". */
export const ISSUE_WIDGET_SHOWS = ["filled", "empty"] as const;
export type IssueWidgetShow = (typeof ISSUE_WIDGET_SHOWS)[number];

/** The content of a custom widget; each kind reads its own keys. */
export const issueWidgetConfigSchema = z.object({
  show: z.enum(ISSUE_WIDGET_SHOWS).optional().catch(undefined),
  /** Whether it is on the issue's public page (a shared link); unset takes
   *  the field's default (`issue-public.ts`). */
  public: z.boolean().optional().catch(undefined),
  text: z.string().max(ISSUE_NOTE_MAX).optional().catch(undefined),
  /** The note's look (`plain` unless chosen), its text size (`normal`
   *  unless chosen) and a hint's symbol (the first unless chosen). */
  noteStyle: z.enum(["callout", "quote"]).optional().catch(undefined),
  noteSize: z.enum(["small", "large"]).optional().catch(undefined),
  noteIcon: z.enum(ISSUE_NOTICE_ICONS).optional().catch(undefined),
  /** A notice: its headline, tone, when it shows, whether a person can
   *  close it, until when, and a button with an address. */
  headline: z
    .string()
    .max(ISSUE_NOTICE_HEADLINE_MAX)
    .optional()
    .catch(undefined),
  tone: z.enum(ISSUE_NOTICE_TONES).optional().catch(undefined),
  /** Always unless rules are set; `matchAny` lets one of them be enough. */
  rules: z
    .array(issueNoticeRuleSchema)
    .max(ISSUE_NOTICE_RULES_MAX)
    .optional()
    .catch(undefined),
  matchAny: z.literal(true).optional().catch(undefined),
  dismissible: z.literal(true).optional().catch(undefined),
  /** Not on closed issues. */
  openOnly: z.literal(true).optional().catch(undefined),
  /** Not after this day (YYYY-MM-DD, the viewer's day). */
  until: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .catch(undefined),
  button: z
    .object({
      label: z.string().max(ISSUE_NOTICE_BUTTON_MAX),
      url: z
        .string()
        .max(2000)
        .refine((url) => normalizeLinkUrl(url) === url),
    })
    .optional()
    .catch(undefined),
  ...issueLinksConfig.shape,
  url: z
    .string()
    .max(2000)
    .refine((url) => normalizeEmbedUrl(url) === url)
    .optional()
    .catch(undefined),
  embed: z.enum(ISSUE_EMBED_KINDS).optional().catch(undefined),
  source: z.enum(ISSUE_LIST_SOURCES).optional().catch(undefined),
  metric: z.enum(ISSUE_KPI_METRICS).optional().catch(undefined),
  warn: z.enum(ISSUE_BANNER_WARNINGS).optional().catch(undefined),
  // `tight` is the default and isn't stored.
  spacing: z.enum(ISSUE_DIVIDER_SPACINGS).optional().catch(undefined),
  // `solid` is the default and isn't stored.
  line: z.enum(ISSUE_DIVIDER_LINES).optional().catch(undefined),
  // The title's extras: the path above it, the sub-issue bar below it.
  path: z.literal(true).optional().catch(undefined),
  progress: z.literal(true).optional().catch(undefined),
  /** The list of sub-issues and relations; modern unless chosen otherwise.
   *  Older settings kept the classic one as `view: "table"`. */
  list: z.enum(ISSUE_LIST_STYLES).optional().catch(undefined),
  /** The labels' look and symbol; tinted and without unless chosen. */
  look: z.enum(ISSUE_LABEL_LOOKS).optional().catch(undefined),
  symbol: z.enum(ISSUE_LABEL_SYMBOLS).optional().catch(undefined),
  shape: z.enum(ISSUE_LABEL_SHAPES).optional().catch(undefined),
  chipSize: z.enum(ISSUE_LABEL_SIZES).optional().catch(undefined),
  /** The comments' list; threads unless chosen otherwise. */
  feed: z.enum(ISSUE_COMMENT_VIEWS).optional().catch(undefined),
  replies: z.enum(ISSUE_COMMENT_REPLIES).optional().catch(undefined),
  /** Comments shown whole instead of cut after a few lines. */
  fullText: z.literal(true).optional().catch(undefined),
  /** The progress bar's own colour (picked among the widget's colours); it
   *  follows the widget's unless one is chosen. */
  barColor: z.enum(PART_COLORS).optional().catch(undefined),
  /** The bar in the statuses' colours (the time left's: a traffic light),
   *  whatever the widget's colour. */
  barStatus: z.literal(true).optional().catch(undefined),
  /** Its shape (`bar` unless chosen), its thickness (`normal` unless
   *  chosen) and its figure (`fraction` unless chosen). */
  barStyle: z.enum(["segments", "ring"]).optional().catch(undefined),
  barSize: z.enum(["thin", "thick"]).optional().catch(undefined),
  progressFigure: z.literal("percent").optional().catch(undefined),
  /** Time in status: the big figure is the time in the status it is in
   *  now, instead of the whole time. */
  timeFigure: z.literal("current").optional().catch(undefined),
  /** The people widget: a stack of avatars or tiles instead of rows, and
   *  who changed the issue among them. */
  peopleView: z.enum(["avatars", "tiles"]).optional().catch(undefined),
  withEditors: z.literal(true).optional().catch(undefined),
  /** The issue list: what its issues share with the open one (all of
   *  it), how many it shows, and whether done ones count too. */
  sources: z
    .array(z.enum(ISSUE_LIST_SOURCES))
    .max(ISSUE_LIST_SOURCES.length)
    .optional()
    .catch(undefined),
  listSize: z
    .union([z.literal(3), z.literal(10)])
    .optional()
    .catch(undefined),
  withClosed: z.literal(true).optional().catch(undefined),
  /** Without the line of counts below the bar. */
  noLegend: z.literal(true).optional().catch(undefined),
  /** The activity's list; `list` unless chosen. */
  log: z.enum(["timeline", "compact"]).optional().catch(undefined),
  /** The activity's times; `relative` unless chosen. */
  when: z.enum(["absolute", "both"]).optional().catch(undefined),
  /** Each change on its own line instead of runs folded. */
  unmerged: z.literal(true).optional().catch(undefined),
  /** The activity's filter by kind of change, above the list. */
  kindFilter: z.literal(true).optional().catch(undefined),
  /** A single value takes on its own colour (status, priority, type, a
   *  passed due date) instead of the accent. */
  valueColor: z.literal(true).optional().catch(undefined),
  /** A card shows its value's own symbol (or avatar) in its tile. */
  heroIcon: z.literal(true).optional().catch(undefined),
  // `timeline` is only read, from older comment settings.
  view: z
    .enum([...ISSUE_BLOCKER_VIEWS, "table", "timeline"])
    .optional()
    .catch(undefined),
});
export type IssueWidgetConfig = z.infer<typeof issueWidgetConfigSchema>;

/** The stored form: no empty values, `undefined` when nothing is left. */
export function cleanIssueWidgetConfig(
  config: IssueWidgetConfig | undefined,
): IssueWidgetConfig | undefined {
  if (!config) return;
  const parsed = issueWidgetConfigSchema.parse(config);
  const entries = Object.entries(parsed).filter(
    ([, value]) =>
      value !== undefined &&
      value !== "" &&
      !(Array.isArray(value) && value.length === 0),
  );
  return entries.length ? Object.fromEntries(entries) : undefined;
}
