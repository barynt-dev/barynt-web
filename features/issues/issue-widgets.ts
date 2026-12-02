/**
 * Widgets a layout can add beyond an issue's own fields. Dependency-free
 * apart from zod and the dashboard's address checks: the server validates
 * stored layouts with it. It must not import `issue-layout`, which reads it
 * while loading.
 */
import { z } from "zod";
import {
  normalizeEmbedUrl,
  normalizeLinkUrl,
} from "@/features/dashboard/widgets";

/** Computed from the issue itself; a layout holds each at most once. */
export const ISSUE_INSIGHTS = [
  "blockers",
  "parent",
  "progress",
  "countdown",
  "statusTime",
  "people",
  "family",
] as const;
export type IssueInsight = (typeof ISSUE_INSIGHTS)[number];

/** With content of their own, so a layout can hold several. */
export const ISSUE_CUSTOM_KINDS = [
  "note",
  "issues",
  "links",
  "embed",
  "kpi",
] as const;
export type IssueCustomKind = (typeof ISSUE_CUSTOM_KINDS)[number];
export type IssueCustomField = `${IssueCustomKind}-${number}`;
export type IssueAddedField = IssueInsight | IssueCustomField;

/** How many of one custom kind a layout takes. */
export const ISSUE_CUSTOM_MAX = 12;

export function issueCustomKind(field: string): IssueCustomKind | undefined {
  const match = /^([a-z]+)-([1-9]\d?)$/.exec(field);
  if (!match || Number(match[2]) > ISSUE_CUSTOM_MAX) return;
  return ISSUE_CUSTOM_KINDS.find((kind) => kind === match[1]);
}

export function isIssueInsight(field: string): field is IssueInsight {
  return (ISSUE_INSIGHTS as readonly string[]).includes(field);
}

export function isIssueAddedField(field: string): field is IssueAddedField {
  return isIssueInsight(field) || !!issueCustomKind(field);
}

/** What an added field is, whichever number it carries. */
export function issueAddedKind(field: IssueAddedField) {
  return isIssueInsight(field)
    ? field
    : (issueCustomKind(field) as IssueCustomKind);
}

/** Which issues of the project a list shows, seen from the open one. */
export const ISSUE_LIST_SOURCES = [
  "labels",
  "assignee",
  "reporter",
  "project",
] as const;
export type IssueListSource = (typeof ISSUE_LIST_SOURCES)[number];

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

/** The widgets that list issues as a card, a banner or a list: the blockers,
 *  and the issue this one belongs to. */
export function isIssueRowWidget(
  field: string,
): field is "blockers" | "parent" {
  return field === "blockers" || field === "parent";
}

/** Whether a widget draws a card (or banner) of its own, which then takes
 *  its background: the blockers and the parent unless set to a list; the description,
 *  comments, sub-issues, relations, attachments and details only when set
 *  to a card. */
export function isIssueCardWidget(
  field: string,
  config: IssueWidgetConfig | undefined,
): boolean {
  if (isIssueRowWidget(field)) return config?.view !== "list";
  return (
    [
      "comments",
      "labels",
      "description",
      "subIssues",
      "relations",
      "attachments",
      "details",
    ].includes(field) && config?.view === "card"
  );
}

export const ISSUE_NOTE_MAX = 2000;
export const ISSUE_LINKS_MAX = 8;

/** The content of a custom widget; each kind reads its own keys. */
export const issueWidgetConfigSchema = z.object({
  text: z.string().max(ISSUE_NOTE_MAX).optional().catch(undefined),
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
