import { z } from "zod";
import {
  CONFIGURABLE_DETAIL_FIELDS,
  DETAIL_FIELD_KEYS,
  type DetailFieldKey,
} from "@/features/projects/detail-fields";
import {
  backgroundOpacitySchema,
  PAINTED_BACKGROUNDS,
  PART_COLORS,
  type PartColor,
} from "@/features/widgets/appearance";
import { ISSUE_GROUP_ICONS, type IssueGroupIcon } from "./field-icons";
import {
  cleanIssueWidgetConfig,
  ISSUE_ADDED_WIDGETS,
  ISSUE_CUSTOM_FIELD_WIDGET_MAX,
  ISSUE_CUSTOM_KINDS,
  ISSUE_CUSTOM_MAX,
  ISSUE_INSIGHTS,
  type IssueAddedField,
  type IssueCustomFieldWidget,
  type IssueCustomKind,
  type IssueInsight,
  type IssueWidgetConfig,
  isIssueAddedField,
  isIssueCustomFieldWidget,
  issueAddedKind,
  issueCustomFieldWidget,
  issueCustomKind,
  issueWidgetConfigSchema,
} from "./issue-widgets";

export const DISCUSSION_FIELDS = ["comments", "activity"] as const;
export type DiscussionField = (typeof DISCUSSION_FIELDS)[number];

/** Which screens a layout is for, see `issue-layout-actions`. */
export const ISSUE_LAYOUT_VARIANTS = ["wide", "compact"] as const;
export type IssueLayoutVariant = (typeof ISSUE_LAYOUT_VARIANTS)[number];

/** Where the issue comes from and when it changed: shown, never edited —
 *  the project and reporter are fixed, the server writes the times. They
 *  once shared one widget, "details" (see `splitIssueDetails`). */
export const ISSUE_META_FIELDS = [
  "project",
  "creator",
  "created",
  "updated",
  "updatedBy",
] as const;
export type IssueMetaField = (typeof ISSUE_META_FIELDS)[number];

/** What the old "details" widget showed. */
const LEGACY_DETAILS_FIELDS: readonly IssueMetaField[] = [
  "project",
  "creator",
  "created",
  "updated",
];

export function isIssueMetaField(field: string): field is IssueMetaField {
  return (ISSUE_META_FIELDS as readonly string[]).includes(field);
}

export const ISSUE_LAYOUT_FIELDS = [
  "title",
  ...DETAIL_FIELD_KEYS,
  "subIssues",
  ...ISSUE_META_FIELDS,
  ...DISCUSSION_FIELDS,
] as const;
/** What every issue has, as opposed to widgets added to a layout. */
export type IssueBuiltinField = (typeof ISSUE_LAYOUT_FIELDS)[number];

/** Dividers are the one widget a layout can hold several of. */
export const ISSUE_DIVIDER_MAX = 99;
export type IssueDividerField = `divider-${number}`;
/** Every field but the title can be taken again, as often as you like: the
 *  second description is `description-2`, and so on. It is the same value,
 *  shown once more — with its own look. */
export type IssueNumberedField =
  `${Exclude<IssueBuiltinField, "title">}-${number}`;
export type IssueLayoutField =
  | IssueBuiltinField
  | IssueNumberedField
  | IssueDividerField
  | IssueAddedField
  | IssueCustomFieldWidget;

/** What a field stands for: `description` for `description-2`; anything else
 *  is its own. */
export function issueBaseField(
  field: string,
): Exclude<IssueLayoutField, IssueNumberedField> {
  const match = /^(.+)-([2-9]|[1-9]\d)$/.exec(field);
  const base = match?.[1];
  const known = ISSUE_LAYOUT_FIELDS.find(
    (each) => each !== "title" && each === base,
  );
  return (known ?? field) as Exclude<IssueLayoutField, IssueNumberedField>;
}

export function isIssueDivider(field: string): field is IssueDividerField {
  const match = /^divider-([1-9]\d?)$/.exec(field);
  return !!match && Number(match[1]) <= ISSUE_DIVIDER_MAX;
}

function isIssueLayoutField(value: unknown): value is IssueLayoutField {
  return (
    typeof value === "string" &&
    (isIssueDivider(value) ||
      isIssueAddedField(value) ||
      isIssueCustomFieldWidget(value) ||
      ISSUE_LAYOUT_FIELDS.some((field) => field === issueBaseField(value)))
  );
}

/** The most entries a layout can hold: every field and every added widget. */
const ISSUE_FIELD_LIMIT =
  ISSUE_LAYOUT_FIELDS.length * ISSUE_CUSTOM_MAX +
  (ISSUE_INSIGHTS.length + ISSUE_CUSTOM_KINDS.length) * ISSUE_CUSTOM_MAX +
  ISSUE_CUSTOM_FIELD_WIDGET_MAX +
  ISSUE_DIVIDER_MAX;

/**
 * Properties are compact key/value rows (status, assignee, dates, …) that sit
 * in the sidebar by default. Content fields are full sections with their own
 * heading (description, sub-issues, comments, …). Only content fields can be
 * hovered onto each other to form a tab group; both kinds can be moved into
 * an existing tab or start a new one from the tab bar.
 */
export const ISSUE_LAYOUT_PROPERTY_FIELDS = [
  "type",
  "status",
  "priority",
  "assignee",
  "dueDate",
  "storyPoints",
  "estimateHours",
  "labels",
  ...ISSUE_META_FIELDS,
] as const satisfies readonly IssueLayoutField[];
/** `structure` arranges the others and shows nothing of the issue. */
export type IssueLayoutFieldKind = "property" | "content" | "structure";

export function issueLayoutFieldKind(
  field: IssueLayoutField,
): IssueLayoutFieldKind {
  if (isIssueDivider(field)) return "structure";
  if (isIssueCustomFieldWidget(field)) return "property";
  return (ISSUE_LAYOUT_PROPERTY_FIELDS as readonly string[]).includes(
    issueBaseField(field),
  )
    ? "property"
    : "content";
}

/**
 * The phone's pinned bar under the header: every property of every group set
 * to pin, in the order the layout lists them — the order they stand in
 * below (BARY-240). Only properties: content has no place in one flat row.
 * `shown` decides for a widget that shows only with (or without) a value.
 * `target` is the group whose scrolling away brings the bar in: the first
 * of them. `undefined` while nothing is pinned.
 */
export function issuePinnedFields(
  layout: Pick<IssueLayout, "propertyGroups">,
  fields: readonly IssueLayoutFieldEntry[],
  shown: (entry: IssueLayoutFieldEntry) => boolean = () => true,
): { target: string; fields: IssueLayoutField[] } | undefined {
  const groups = layout.propertyGroups ?? {};
  const pinned = fields.filter(
    (entry) =>
      !!entry.group &&
      !!groups[entry.group]?.pin &&
      issueLayoutFieldKind(entry.field) === "property" &&
      shown(entry),
  );
  const target = pinned[0]?.group;
  return target
    ? { target, fields: pinned.map((entry) => entry.field) }
    : undefined;
}

/** Groups can hold any widget except the issue title and structural dividers. */
export function canJoinIssuePropertyGroup(field: IssueLayoutField): boolean {
  return (
    isIssueLayoutField(field) && field !== "title" && !isIssueDivider(field)
  );
}

/**
 * Every field is a widget, as on the dashboard: it takes half or the whole
 * width of its area (`M`, `W`) and can be named and coloured. Properties
 * also have a fixed height; content grows with what it holds.
 */
export const ISSUE_WIDGET_SIZES = ["M", "W"] as const;
export type IssueWidgetSize = (typeof ISSUE_WIDGET_SIZES)[number];

/** The sizes layouts were once saved with, to the nearest of the two: the
 *  narrow ones to half, the wide one to the whole row. */
const LEGACY_WIDGET_SIZES: Record<string, IssueWidgetSize> = {
  XS: "M",
  S: "M",
  L: "W",
};

/** The dashboard's four: `none` is its "Standard" without a card, where the
 *  accent colours just the header. */
export const ISSUE_WIDGET_BACKGROUNDS = [
  "none",
  ...PAINTED_BACKGROUNDS,
] as const;
export type IssueWidgetBackground = (typeof ISSUE_WIDGET_BACKGROUNDS)[number];

export type IssueWidgetLook = {
  size?: IssueWidgetSize;
  /** Shown instead of the field's own name. */
  title?: string;
  accent?: PartColor;
  background?: IssueWidgetBackground;
  /** Single parts in a colour of their own, instead of following `accent`. */
  /** The background in a colour of its own, instead of the accent. */
  backgroundColor?: PartColor;
  /** Where a gradient ends, instead of the plain surface. */
  gradientColor?: PartColor;
  /** How strong the background is, in percent; unset is full. */
  backgroundOpacity?: number;
  /** The strength of the gradient's second colour, in percent. */
  gradientOpacity?: number;
  titleColor?: PartColor;
  iconColor?: PartColor;
  textColor?: PartColor;
};

/** The parts of a widget that take a colour: its header's name and icon, and
 *  the text below (for the issue's title: the title itself). */
export const ISSUE_WIDGET_COLOR_PARTS = [
  "titleColor",
  "iconColor",
  "textColor",
] as const;
export type IssueWidgetColorPart = (typeof ISSUE_WIDGET_COLOR_PARTS)[number];

/** The colour an issue's widget is really drawn in while no accent is chosen
 *  — what its colour picker marks. `card`: the colour of a widget that draws
 *  its own card. Mirrors the fallbacks in `issueDetail.module.scss`. */
export function issueShownAccent(
  background: IssueWidgetBackground | undefined,
  card?: PartColor,
): PartColor {
  if (card) return card;
  if (background === "fill") return "blue";
  return background && background !== "none" ? "gray" : "onSurface";
}

export function issueWidgetColorParts(
  field: IssueLayoutField,
): readonly IssueWidgetColorPart[] {
  // The issue's title has no header, only text.
  // A divider is its line: the accent is all there is to colour.
  if (isIssueDivider(field)) return [];
  return field === "title" ? ["textColor"] : ISSUE_WIDGET_COLOR_PARTS;
}

/** The sizes a field offers: a divider is always a whole row. */
export function issueWidgetSizes(field: IssueLayoutField): IssueWidgetSize[] {
  return isIssueDivider(field) ? ["W"] : ["M", "W"];
}

/** A group holds several properties, so it starts as wide as its area. */
export const ISSUE_PROPERTY_GROUP_SIZES: IssueWidgetSize[] = ["M", "W"];

export function defaultIssueWidgetSize(
  field: IssueLayoutField,
): IssueWidgetSize {
  if (isIssueAddedField(field))
    return ISSUE_ADDED_WIDGETS[issueAddedKind(field)].wide ? "W" : "M";
  if (issueLayoutFieldKind(field) !== "property") return "W";
  // Half the sidebar each, two to a line; these three need the whole line.
  const base = issueBaseField(field);
  return base === "dueDate" || base === "labels" ? "W" : "M";
}

export function issueWidgetSize(entry: {
  field: IssueLayoutField;
  size?: IssueWidgetSize;
}): IssueWidgetSize {
  return entry.size && issueWidgetSizes(entry.field).includes(entry.size)
    ? entry.size
    : defaultIssueWidgetSize(entry.field);
}

/**
 * The stored form of a look: only what differs from the default, so an
 * untouched widget and one set back to default compare equal.
 */
function cleanLook(
  look: IssueWidgetLook,
  sizes: readonly IssueWidgetSize[],
  defaultSize: IssueWidgetSize,
): IssueWidgetLook {
  const title = look.title?.trim().slice(0, ISSUE_LAYOUT_TAB_NAME_MAX);
  return {
    ...(look.size &&
      look.size !== defaultSize &&
      sizes.includes(look.size) && { size: look.size }),
    ...(title && { title }),
    ...(look.accent && { accent: look.accent }),
    // Left out, a widget is bare.
    ...(look.background && { background: look.background }),
    ...(look.backgroundColor && { backgroundColor: look.backgroundColor }),
    ...(look.gradientColor && { gradientColor: look.gradientColor }),
    ...(look.backgroundOpacity &&
      look.backgroundOpacity < 100 && {
        backgroundOpacity: look.backgroundOpacity,
      }),
    ...(look.gradientOpacity &&
      look.gradientOpacity < 100 && {
        gradientOpacity: look.gradientOpacity,
      }),
    ...(look.titleColor && { titleColor: look.titleColor }),
    ...(look.iconColor && { iconColor: look.iconColor }),
    ...(look.textColor && { textColor: look.textColor }),
  };
}

/** Independent of the order the keys were written in. */
function configSignature(config: IssueWidgetConfig | undefined) {
  if (!config) return "";
  return JSON.stringify(config, (_key, value: unknown) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(
          Object.entries(value).sort(([left], [right]) =>
            left.localeCompare(right),
          ),
        )
      : value,
  );
}

function lookSignature(look: IssueWidgetLook | undefined) {
  return [
    look?.size,
    look?.title,
    look?.accent,
    look?.background,
    look?.backgroundColor,
    look?.gradientColor,
    look?.backgroundOpacity,
    look?.gradientOpacity,
    look?.titleColor,
    look?.iconColor,
    look?.textColor,
  ].join(":");
}

function storedConfig(config: IssueWidgetConfig | undefined) {
  const clean = cleanIssueWidgetConfig(config);
  return clean ? { config: clean } : {};
}

function cleanGroup({
  orientation,
  view,
  columns,
  labels,
  dividers,
  titleDivider,
  icon,
  titleKey,
  density,
  fold,
  pin,
  ...look
}: IssuePropertyGroup): IssuePropertyGroup {
  return {
    orientation,
    ...(titleKey && { titleKey }),
    ...(view && { view }),
    ...(columns && { columns }),
    ...(labels && { labels }),
    ...(dividers && { dividers }),
    ...(titleDivider && { titleDivider }),
    ...(icon && { icon }),
    ...(density && { density }),
    ...(fold && { fold }),
    ...(pin && { pin }),
    ...cleanLook(look, ISSUE_PROPERTY_GROUP_SIZES, "W"),
  };
}

function cleanTabLook({
  style,
  stretch,
  icons,
  column,
  ...look
}: IssueTabGroupLook): IssueTabGroupLook {
  // A tab bar has names only: no icon, no text of its own.
  const {
    title: _title,
    iconColor: _icon,
    textColor: _text,
    ...rest
  } = cleanLook(look, ISSUE_TAB_GROUP_SIZES, "W");
  return {
    ...(style && { style }),
    ...(stretch && { stretch }),
    ...(icons && { icons }),
    ...(column && { column }),
    ...rest,
  };
}

function groupSignature(group: IssuePropertyGroup | undefined) {
  return [
    group?.orientation,
    group?.view,
    group?.columns,
    group?.labels,
    group?.dividers,
    group?.titleDivider,
    group?.icon,
    group?.titleKey,
    group?.density,
    group?.fold,
    group?.pin,
    lookSignature(group),
  ].join(":");
}

function tabLookSignature(look: IssueTabGroupLook | undefined) {
  return [
    look?.style,
    look?.stretch,
    look?.icons,
    look?.column,
    lookSignature(look),
  ].join(":");
}

/** Lenient on purpose: an unknown value falls back to the default instead of
 *  throwing the whole layout away. */
const widgetLookShape = {
  size: z
    .preprocess(
      (size) => (typeof size === "string" && LEGACY_WIDGET_SIZES[size]) || size,
      z.enum(ISSUE_WIDGET_SIZES).optional(),
    )
    .catch(undefined),
  title: z.string().optional().catch(undefined),
  accent: z.enum(PART_COLORS).optional().catch(undefined),
  background: z.enum(ISSUE_WIDGET_BACKGROUNDS).optional().catch(undefined),
  backgroundColor: z.enum(PART_COLORS).optional().catch(undefined),
  gradientColor: z.enum(PART_COLORS).optional().catch(undefined),
  backgroundOpacity: backgroundOpacitySchema.optional().catch(undefined),
  gradientOpacity: backgroundOpacitySchema.optional().catch(undefined),
  titleColor: z.enum(PART_COLORS).optional().catch(undefined),
  iconColor: z.enum(PART_COLORS).optional().catch(undefined),
  textColor: z.enum(PART_COLORS).optional().catch(undefined),
};

/**
 * Properties can be bundled into a group: a card with an optional title that
 * lays its properties out side by side (`horizontal`) or as rows
 * (`vertical`). A field joins a group through `fields[].group`; the members
 * of a group always sit next to each other in one region, at the place of
 * the first one (`normalizeIssuePropertyGroups`).
 */
export const ISSUE_PROPERTY_GROUP_ORIENTATIONS = [
  "horizontal",
  "vertical",
] as const;
export type IssuePropertyGroupOrientation =
  (typeof ISSUE_PROPERTY_GROUP_ORIENTATIONS)[number];
/** How a group lines its properties up, beyond its orientation. */
/** Names the standard layouts give their groups: shown in the language
 *  of whoever looks, unlike a title typed in (`IssuePropertyGroupLayout`). */
export const ISSUE_GROUP_TITLE_KEYS = [
  "planning",
  "details",
  // Where new custom fields join (`withIssueCustomFields`).
  "customFields",
] as const;
export type IssueGroupTitleKey = (typeof ISSUE_GROUP_TITLE_KEYS)[number];

export type IssuePropertyGroupLayout = {
  /** A standard name in place of a title, translated where it shows; a
   *  title typed in wins. */
  titleKey?: IssueGroupTitleKey;
  /** As a card like the sub-issues': tile, name and count, each property on
   *  a ground of its own. */
  view?: "card";
  /** Most columns a horizontal group uses; left out, as many as fit. */
  columns?: IssuePropertyGroupColumns;
  /** `hidden` drops the properties' names, leaving the values. */
  labels?: "hidden";
  dividers?: true;
  /** Separates the title from the members. */
  titleDivider?: true;
  /** In front of the group's title; it also stands on its own. */
  icon?: IssueGroupIcon;
  /** How tall a vertical group's rows are; `normal` unless chosen. */
  density?: Exclude<IssuePropertyGroupDensity, "normal">;
  /** The starting state of a titled group. */
  fold?: "open" | "closed";
  /** Without a side column: once the group has scrolled away, a one-line
   *  copy of its type, status, priority and assignee stays under the header. */
  pin?: true;
};
/** A vertical group's rows: close together, as they are, or with room. */
export const ISSUE_PROPERTY_GROUP_DENSITIES = [
  "compact",
  "normal",
  "spacious",
] as const;
export type IssuePropertyGroupDensity =
  (typeof ISSUE_PROPERTY_GROUP_DENSITIES)[number];
export const ISSUE_PROPERTY_GROUP_COLUMNS = [2, 3, 4] as const;
export type IssuePropertyGroupColumns =
  (typeof ISSUE_PROPERTY_GROUP_COLUMNS)[number];
export type IssuePropertyGroup = IssueWidgetLook &
  IssuePropertyGroupLayout & {
    orientation: IssuePropertyGroupOrientation;
  };

/** The look of a tab group: its bar and, as for any widget, size and colour.
 *  Keyed by the group's id (`discussion` or the inline group's tab id). */
export const ISSUE_TAB_STYLES = ["underline", "pills", "segmented"] as const;
export type IssueTabStyle = (typeof ISSUE_TAB_STYLES)[number];
export type IssueTabGroupLook = Omit<IssueWidgetLook, "title"> & {
  style?: Exclude<IssueTabStyle, "underline">;
  /** The tabs share the whole width. */
  stretch?: true;
  /** Field icons in front of the names; left out, see
   *  `issueTabGroupShowsIcons`. */
  icons?: "shown" | "hidden";
  /** Stands in the sidebar; left out, in the main column. */
  column?: "sidebar";
};

/** The column a tab group stands in (`IssueTabGroupLook.column`). */
export function issueTabGroupColumn(
  layout: IssueLayout,
  id: IssueLayoutTab | "discussion",
): "main" | "sidebar" {
  return id !== "discussion" && layout.tabLooks?.[id]?.column === "sidebar"
    ? "sidebar"
    : "main";
}
export const ISSUE_TAB_GROUP_SIZES: IssueWidgetSize[] = ["M", "W"];
const PROPERTY_GROUP_ID = /^g[1-9]\d{0,2}$/;

/** Longest custom tab name; longer input is cut, not rejected. */
export const ISSUE_LAYOUT_TAB_NAME_MAX = 40;
export type IssueLayoutTab =
  | DiscussionField
  | `tab:${IssueLayoutField}`
  | `tab:${IssueLayoutField}:${number}`;
export type IssueLayoutRegion = "main" | "sidebar" | IssueLayoutTab;

/** A tab's field and number: `tab:<field>` or `tab:<field>:<n>`. A custom
 *  field's widget has a colon of its own (`tab:cf:abc:2`). */
function parseTabId(
  value: string,
): { field: IssueLayoutField; number?: string } | undefined {
  if (!value.startsWith("tab:")) return;
  const rest = value.slice(4);
  if (isIssueLayoutField(rest)) return { field: rest };
  const match = /^(.+):([1-9]\d?)$/.exec(rest);
  if (match && isIssueLayoutField(match[1]))
    return { field: match[1], number: match[2] };
}

function isTabId(value: unknown): value is IssueLayoutTab {
  if (typeof value !== "string") return false;
  if (isDiscussionField(value)) return true;
  const parsed = parseTabId(value);
  return !!parsed && !isIssueDivider(parsed.field);
}

/** The number that tells a second tab of a field from the first. */
export function issueLayoutTabNumber(tab: IssueLayoutTab): string | undefined {
  return parseTabId(tab)?.number;
}

export function isIssueLayoutRegion(
  value: unknown,
): value is IssueLayoutRegion {
  return value === "main" || value === "sidebar" || isTabId(value);
}

const DEFAULT_TITLE_FIELD = { field: "title", region: "main" } as const;
const DEFAULT_DISCUSSION_FIELDS = DISCUSSION_FIELDS.map((field) => ({
  field,
  region: field,
}));

export function isDiscussionField(field: string): field is DiscussionField {
  return field === "comments" || field === "activity";
}

/** Only the title has to stay; comments and activity are widgets like any. */
export function isProtectedIssueLayoutField(
  field: IssueLayoutField,
): field is "title" {
  return field === "title";
}

/** Takes a widget off the layout. Comments and activity are remembered as
 * taken away, so loading the layout doesn't bring them back. */
export function removeIssueLayoutField(
  layout: IssueLayout,
  field: IssueLayoutField,
): IssueLayout {
  const entry = layout.fields.find((each) => each.field === field);
  if (!entry || isProtectedIssueLayoutField(field)) return layout;
  const source = isIssueLayoutTab(entry.region)
    ? issueLayoutTabGroups(layout).find(({ tabs }) =>
        tabs.includes(entry.region as IssueLayoutTab),
      )
    : undefined;
  const next: IssueLayout = {
    ...layout,
    fields: layout.fields.filter((each) => each.field !== field),
    ...(isDiscussionField(field) && {
      noDiscussion: [...new Set([...(layout.noDiscussion ?? []), field])],
    }),
    // Else it would join its group again on the next load.
    ...(isIssueCustomFieldWidget(field) && {
      noCustomFields: [...new Set([...(layout.noCustomFields ?? []), field])],
    }),
  };
  return source && source.id !== "discussion"
    ? dissolveLoneTab(next, { id: source.id, tabs: source.tabs })
    : next;
}

export function isIssueLayoutTab(
  region: IssueLayoutRegion,
): region is IssueLayoutTab {
  return region !== "main" && region !== "sidebar";
}

export function issueLayoutTabs(layout: IssueLayout): IssueLayoutTab[] {
  const tabs = new Set<IssueLayoutTab>();
  for (const { region } of layout.fields) {
    if (isIssueLayoutTab(region)) tabs.add(region);
  }
  const order = layout.tabOrder?.filter((tab) => tabs.has(tab)) ?? [];
  return [...new Set([...order, ...tabs])];
}

export function issueLayoutTabGroups(
  layout: IssueLayout,
  tabs = issueLayoutTabs(layout),
): { id: IssueLayoutTab | "discussion"; tabs: IssueLayoutTab[] }[] {
  const inline = (Object.keys(layout.tabGroups ?? {}) as IssueLayoutTab[]).map(
    (id) => ({
      id,
      tabs: tabs.filter((tab) => layout.tabGroups?.[id]?.includes(tab)),
    }),
  );
  return [
    ...inline.filter((group) => group.tabs.length > 0),
    {
      id: "discussion",
      tabs: tabs.filter(
        (tab) => !inline.some((group) => group.tabs.includes(tab)),
      ),
    },
  ];
}

export function canGroupIssueLayoutField(field: IssueLayoutField) {
  return issueLayoutFieldKind(field) === "content";
}

/** The custom name of a tab, or `undefined` while it uses its derived one. */
export function issueLayoutTabName(layout: IssueLayout, tab: IssueLayoutTab) {
  return layout.tabNames?.[tab];
}

/** Names a tab; an empty name returns it to its derived label. */
export function renameIssueLayoutTab(
  layout: IssueLayout,
  tab: IssueLayoutTab,
  name: string,
): IssueLayout {
  const trimmed = name.trim().slice(0, ISSUE_LAYOUT_TAB_NAME_MAX);
  const { [tab]: _, ...rest } = layout.tabNames ?? {};
  if (!trimmed && !layout.tabNames?.[tab]) return layout;
  if (trimmed && trimmed === layout.tabNames?.[tab]) return layout;
  const tabNames = trimmed ? { ...rest, [tab]: trimmed } : rest;
  const { tabNames: _old, ...base } = layout;
  return Object.keys(tabNames).length ? { ...base, tabNames } : base;
}

/** Gives a tab a symbol of its own; `undefined` returns it to its field's. */
export function setIssueLayoutTabIcon(
  layout: IssueLayout,
  tab: IssueLayoutTab,
  icon: IssueGroupIcon | undefined,
): IssueLayout {
  if (icon === layout.tabIcons?.[tab]) return layout;
  const { [tab]: _, ...rest } = layout.tabIcons ?? {};
  const tabIcons = icon ? { ...rest, [tab]: icon } : rest;
  const { tabIcons: _old, ...base } = layout;
  return Object.keys(tabIcons).length ? { ...base, tabIcons } : base;
}

/** The field a tab is named after. */
export function issueLayoutTabField(tab: IssueLayoutTab): IssueLayoutField {
  const field = parseTabId(tab)?.field;
  if (field) return field;
  return tab === "activity" ? "activity" : "comments";
}

export function issueLayoutTabMessage(tab: IssueLayoutTab) {
  return issueLayoutFieldMessage(issueLayoutTabField(tab));
}

/** Comments, activity and the details bring their icons along; a bar without
 *  them stays text only until someone asks. */
export function issueTabGroupDefaultIcons(
  tabs: readonly IssueLayoutTab[],
): boolean {
  return tabs.some((tab) =>
    ["comments", "activity", "details", ...ISSUE_META_FIELDS].includes(
      issueLayoutTabField(tab),
    ),
  );
}

export function issueTabGroupShowsIcons(
  look: IssueTabGroupLook | undefined,
  tabs: readonly IssueLayoutTab[],
): boolean {
  return look?.icons ? look.icons === "shown" : issueTabGroupDefaultIcons(tabs);
}

export function nextIssueLayoutTab(
  layout: IssueLayout,
  field: IssueLayoutField,
): IssueLayoutTab {
  const taken = new Set([
    ...issueLayoutTabs(layout),
    // A new group must not inherit the look of one that used its id before.
    ...Object.keys(layout.tabLooks ?? {}),
    ...Object.keys(layout.tabGroups ?? {}),
    ...Object.keys(layout.tabNames ?? {}),
    ...Object.keys(layout.tabIcons ?? {}),
  ]);
  // The field's own tab first — for comments and activity the one they start
  // in, so moving one out and back is the same tab again, not a second one.
  let tab: IssueLayoutTab = isDiscussionField(field) ? field : `tab:${field}`;
  let index = 1;
  while (taken.has(tab)) {
    index += 1;
    tab = `tab:${field}:${index}`;
  }
  return tab;
}

type IssueLayoutTabNames = Partial<Record<IssueLayoutTab, string>>;

/** Drops empty names and names of tabs that no longer hold a field. */
function liveTabNames(
  fields: readonly { region: IssueLayoutRegion }[],
  tabNames: IssueLayoutTabNames,
): { tabNames?: IssueLayoutTabNames } {
  const live = Object.entries(tabNames).flatMap(([tab, name]) => {
    const trimmed = name?.trim().slice(0, ISSUE_LAYOUT_TAB_NAME_MAX);
    return trimmed && fields.some(({ region }) => region === tab)
      ? [[tab, trimmed] as const]
      : [];
  });
  return live.length ? { tabNames: Object.fromEntries(live) } : {};
}

/** Drops unknown symbols and those of tabs that no longer hold a field. */
function liveTabIcons(
  fields: readonly { region: IssueLayoutRegion }[],
  tabIcons: Partial<Record<IssueLayoutTab, string>>,
): { tabIcons?: Partial<Record<IssueLayoutTab, IssueGroupIcon>> } {
  const live = Object.entries(tabIcons).flatMap(([tab, icon]) => {
    const known = ISSUE_GROUP_ICONS.find((option) => option === icon);
    return known && fields.some(({ region }) => region === tab)
      ? [[tab, known] as const]
      : [];
  });
  return live.length ? { tabIcons: Object.fromEntries(live) } : {};
}

/**
 * Layouts saved while the origin and times were one widget, "details": in
 * its place, with its area, group and look, each of them as a widget of its
 * own — those the layout doesn't hold already. Its size and name stay
 * behind: a single value has its own, and "Details" names none of them.
 */
function splitIssueDetails(input: unknown): unknown {
  if (!input || typeof input !== "object" || !("fields" in input)) return input;
  input = withoutCustomFieldsWidget(input);
  // A tab that held the widget is the first of them now, wherever the tab
  // is named: order, groups, names, looks, symbols.
  const raw = JSON.stringify(input).includes('"tab:details')
    ? JSON.parse(
        JSON.stringify(input).replaceAll('"tab:details', '"tab:project'),
      )
    : input;
  const { fields } = raw as { fields: unknown };
  if (!Array.isArray(fields)) return raw;
  const index = fields.findIndex(
    (entry) => entry && typeof entry === "object" && entry.field === "details",
  );
  if (index < 0) return raw;
  const { field: _, size: _size, title: _title, ...kept } = fields[index];
  const held = new Set(
    fields.map((entry) => entry && typeof entry === "object" && entry.field),
  );
  // The four it was made of; later values (updated by) are added by hand.
  const split = LEGACY_DETAILS_FIELDS.filter((field) => !held.has(field)).map(
    (field) => ({ ...kept, field }),
  );
  return {
    ...raw,
    fields: [...fields.slice(0, index), ...split, ...fields.slice(index + 1)],
  };
}

/**
 * Layouts saved while the custom fields were one widget, "customFields",
 * before each became a widget of its own: without it — the fields come
 * back on their own, in their group (`withIssueCustomFields`).
 */
function withoutCustomFieldsWidget(input: object): object {
  const { fields } = input as { fields: unknown };
  if (!Array.isArray(fields)) return input;
  const legacy = (entry: unknown) =>
    !!entry &&
    typeof entry === "object" &&
    "field" in entry &&
    typeof entry.field === "string" &&
    /^customFields(-\d+)?$/.test(entry.field);
  return fields.some(legacy)
    ? { ...input, fields: fields.filter((entry) => !legacy(entry)) }
    : input;
}

export const issueLayoutSchema = z.preprocess(
  splitIssueDetails,
  z
    .object({
      fields: z
        .array(
          z.object({
            field: z.custom<IssueLayoutField>(isIssueLayoutField),
            region: z.custom<IssueLayoutRegion>(isIssueLayoutRegion),
            group: z.string().regex(PROPERTY_GROUP_ID).optional(),
            config: issueWidgetConfigSchema.optional().catch(undefined),
            ...widgetLookShape,
          }),
        )
        .max(ISSUE_FIELD_LIMIT),
      tabOrder: z
        .array(z.custom<IssueLayoutTab>(isTabId))
        .max(ISSUE_FIELD_LIMIT)
        .optional(),
      tabGroups: z
        .partialRecord(
          z.custom<IssueLayoutTab>(isTabId),
          z.array(z.custom<IssueLayoutTab>(isTabId)).max(ISSUE_FIELD_LIMIT),
        )
        .refine((groups) => {
          const members = Object.values(groups).flat();
          return (
            Object.keys(groups).length <= ISSUE_FIELD_LIMIT &&
            new Set(members).size === members.length
          );
        })
        .optional(),
      tabLooks: z
        .record(
          z.string().max(60),
          z.object({
            style: z.enum(["pills", "segmented"]).optional().catch(undefined),
            stretch: z.literal(true).optional().catch(undefined),
            icons: z.enum(["shown", "hidden"]).optional().catch(undefined),
            column: z.literal("sidebar").optional().catch(undefined),
            size: widgetLookShape.size,
            accent: widgetLookShape.accent,
            background: widgetLookShape.background,
            backgroundColor: widgetLookShape.backgroundColor,
            gradientColor: widgetLookShape.gradientColor,
            backgroundOpacity: widgetLookShape.backgroundOpacity,
            gradientOpacity: widgetLookShape.gradientOpacity,
            titleColor: widgetLookShape.titleColor,
          }),
        )
        .optional()
        .catch(undefined),
      propertyGroups: z
        .record(
          z.string().regex(PROPERTY_GROUP_ID),
          z.object({
            orientation: z.enum(ISSUE_PROPERTY_GROUP_ORIENTATIONS),
            view: z.literal("card").optional().catch(undefined),
            columns: z
              .union([z.literal(2), z.literal(3), z.literal(4)])
              .optional()
              .catch(undefined),
            labels: z.literal("hidden").optional().catch(undefined),
            dividers: z.literal(true).optional().catch(undefined),
            titleDivider: z.literal(true).optional().catch(undefined),
            icon: z.enum(ISSUE_GROUP_ICONS).optional().catch(undefined),
            titleKey: z
              .enum(ISSUE_GROUP_TITLE_KEYS)
              .optional()
              .catch(undefined),
            density: z
              .enum(["compact", "spacious"])
              .optional()
              .catch(undefined),
            fold: z.enum(["open", "closed"]).optional().catch(undefined),
            pin: z.literal(true).optional().catch(undefined),
            ...widgetLookShape,
          }),
        )
        .optional(),
      tabNames: z
        .partialRecord(
          z.custom<IssueLayoutTab>(isTabId),
          // Lenient on purpose: an odd name is trimmed or dropped by
          // `liveTabNames`, it never throws the whole layout away.
          z.string().max(ISSUE_LAYOUT_TAB_NAME_MAX * 4),
        )
        .optional(),
      // Lenient as the names: an unknown symbol is dropped, not the layout.
      tabIcons: z
        .partialRecord(z.custom<IssueLayoutTab>(isTabId), z.string().max(64))
        .optional()
        .catch(undefined),
      noDiscussion: z
        .array(z.enum(DISCUSSION_FIELDS))
        .max(DISCUSSION_FIELDS.length)
        .optional()
        .catch(undefined),
      noCustomFields: z
        .array(
          z.custom<IssueCustomFieldWidget>(
            (value) =>
              typeof value === "string" && isIssueCustomFieldWidget(value),
          ),
        )
        .max(ISSUE_CUSTOM_FIELD_WIDGET_MAX)
        .optional()
        .catch(undefined),
    })
    .refine(
      ({ fields }) =>
        new Set(fields.map(({ field }) => field)).size === fields.length,
    )
    .transform(
      ({
        fields,
        tabOrder,
        tabGroups,
        tabNames,
        tabIcons,
        propertyGroups,
        tabLooks,
        noDiscussion,
        noCustomFields,
      }): IssueLayout => {
        const all = [
          ...(!fields.some(({ field }) => field === "title")
            ? [DEFAULT_TITLE_FIELD]
            : []),
          ...fields.map(({ field, region, group, config, ...look }) => ({
            field,
            region,
            ...(group && { group }),
            ...storedConfig(config),
            ...cleanLook(
              look,
              issueWidgetSizes(field),
              defaultIssueWidgetSize(field),
            ),
          })),
          ...DEFAULT_DISCUSSION_FIELDS.filter(
            (entry) =>
              !noDiscussion?.includes(entry.field) &&
              !fields.some(({ field }) => field === entry.field),
          ),
        ];
        return normalizeIssuePropertyGroups({
          ...(() => {
            const gone = [...new Set(noDiscussion)].filter(
              (field) => !fields.some((entry) => entry.field === field),
            );
            return gone.length ? { noDiscussion: gone } : {};
          })(),
          ...(() => {
            const gone = [...new Set(noCustomFields)].filter(
              (field) => !fields.some((entry) => entry.field === field),
            );
            return gone.length ? { noCustomFields: gone } : {};
          })(),
          ...(tabLooks && {
            tabLooks: Object.fromEntries(
              Object.entries(tabLooks).flatMap(([id, look]) => {
                const next = cleanTabLook(look);
                return (id === "discussion" || isTabId(id)) &&
                  Object.keys(next).length
                  ? [[id, next]]
                  : [];
              }),
            ),
          }),
          ...(tabOrder && { tabOrder: [...new Set(tabOrder)] }),
          ...(tabGroups && { tabGroups }),
          ...(tabNames && liveTabNames(all, tabNames)),
          ...(tabIcons && liveTabIcons(all, tabIcons)),
          ...(propertyGroups && {
            propertyGroups: Object.fromEntries(
              Object.entries(propertyGroups).map(([id, group]) => [
                id,
                cleanGroup(group),
              ]),
            ),
          }),
          fields: all,
        });
      },
    ),
);

export type IssueLayoutFieldEntry = IssueWidgetLook & {
  field: IssueLayoutField;
  region: IssueLayoutRegion;
  /** The property group it belongs to, see `IssuePropertyGroup`. */
  group?: string;
  /** What a custom widget shows, see `issue-widgets`. */
  config?: IssueWidgetConfig;
};

/** Written out rather than inferred: the schema's transform uses it. A
 *  type, not an interface, so it stays assignable to Prisma's `Json`. */
export type IssueLayout = {
  fields: IssueLayoutFieldEntry[];
  tabOrder?: IssueLayoutTab[];
  tabGroups?: Partial<Record<IssueLayoutTab, IssueLayoutTab[]>>;
  tabNames?: Partial<Record<IssueLayoutTab, string>>;
  /** A tab's own symbol, in place of its field's, while its bar shows
   *  symbols. */
  tabIcons?: Partial<Record<IssueLayoutTab, IssueGroupIcon>>;
  propertyGroups?: Record<string, IssuePropertyGroup>;
  tabLooks?: Record<string, IssueTabGroupLook>;
  /** Comments and activity the layout has taken away; every other layout
   *  has them. */
  noDiscussion?: DiscussionField[];
  /** Custom fields the layout has taken away: they don't join their group
   *  again (`withIssueCustomFields`). */
  noCustomFields?: IssueCustomFieldWidget[];
};

/** The issue's own fields in their standard order — what the widget
 *  gallery offers to add again. The default layout below arranges them
 *  (and a few added widgets) its own way. */
export const DEFAULT_ISSUE_FIELDS: readonly IssueLayoutField[] = [
  "title",
  "description",
  "parent",
  "subIssues",
  "relations",
  "attachments",
  "type",
  "status",
  "priority",
  "assignee",
  "dueDate",
  "storyPoints",
  "estimateHours",
  "labels",
  ...ISSUE_META_FIELDS,
  ...DISCUSSION_FIELDS,
];

/**
 * The wide layout every issue starts with, until a person, project or
 * workspace saves its own — taken from the Platform project's. Main
 * column: blocker and parent banners, the title, description, sub-issues,
 * relations and attachments, comments and activity as tabs. Sidebar:
 * assignee, status, type and priority as one group, story points, estimate
 * and due date as "Planung", labels, watchers, then the issue's details as
 * a third group.
 */
export const DEFAULT_ISSUE_LAYOUT: IssueLayout = {
  fields: [
    {
      field: "blockers",
      accent: "red",
      config: {
        list: "classic",
        view: "banner",
      },
      region: "main",
      background: "gradient",
      gradientColor: "red",
      backgroundOpacity: 30,
    },
    {
      field: "parent",
      accent: "amber",
      config: {
        view: "banner",
      },
      region: "main",
      background: "gradient",
      gradientColor: "amber",
      backgroundOpacity: 30,
    },
    {
      field: "title",
      accent: "onSurface",
      region: "main",
      backgroundOpacity: 50,
    },
    {
      field: "description",
      accent: "blue",
      config: {
        view: "card",
      },
      region: "main",
    },
    {
      field: "subIssues",
      accent: "teal",
      config: {
        view: "card",
      },
      region: "main",
      backgroundOpacity: 60,
    },
    {
      field: "relations",
      accent: "green",
      config: {
        view: "card",
      },
      region: "main",
    },
    {
      field: "attachments",
      accent: "lime",
      config: {
        view: "card",
      },
      region: "main",
    },
    {
      field: "comments",
      accent: "blue",
      config: {
        feed: "cards",
      },
      region: "comments",
    },
    {
      field: "activity",
      config: {
        log: "timeline",
        kindFilter: true,
      },
      region: "activity",
      background: "tint",
    },
    {
      field: "assignee",
      group: "g1",
      accent: "gray",
      region: "sidebar",
      background: "tint",
      backgroundOpacity: 20,
    },
    {
      field: "status",
      group: "g1",
      region: "sidebar",
      background: "tint",
      backgroundOpacity: 20,
    },
    {
      field: "type",
      group: "g1",
      accent: "gray",
      region: "sidebar",
      background: "tint",
      backgroundOpacity: 20,
    },
    {
      field: "priority",
      group: "g1",
      region: "sidebar",
      background: "tint",
      backgroundOpacity: 20,
    },
    {
      field: "storyPoints",
      group: "g3",
      accent: "onSurface",
      region: "sidebar",
      iconColor: "onSurface",
      backgroundColor: "gray",
      backgroundOpacity: 20,
    },
    {
      field: "estimateHours",
      group: "g3",
      accent: "onSurface",
      region: "sidebar",
      iconColor: "onSurface",
      backgroundColor: "gray",
      backgroundOpacity: 20,
    },
    {
      field: "dueDate",
      group: "g3",
      accent: "onSurface",
      config: {
        valueColor: true,
      },
      region: "sidebar",
      iconColor: "onSurface",
      backgroundColor: "gray",
      backgroundOpacity: 20,
    },
    {
      field: "labels",
      accent: "amber",
      config: {
        view: "card",
        chipSize: "large",
      },
      region: "sidebar",
    },
    {
      size: "W",
      field: "watchers",
      accent: "pink",
      config: {
        view: "card",
      },
      region: "sidebar",
    },
    {
      field: "divider-1",
      config: {
        line: "none",
      },
      region: "sidebar",
    },
    {
      field: "updated",
      group: "g2",
      accent: "gray",
      region: "sidebar",
      iconColor: "onSurface",
    },
    {
      field: "created",
      group: "g2",
      accent: "onSurface",
      region: "sidebar",
      iconColor: "onSurface",
    },
    {
      field: "creator",
      group: "g2",
      accent: "gray",
      region: "sidebar",
      iconColor: "onSurface",
    },
    {
      field: "project",
      group: "g2",
      accent: "gray",
      region: "sidebar",
      iconColor: "onSurface",
    },
    {
      field: "updatedBy",
      group: "g2",
      region: "sidebar",
      iconColor: "onSurface",
    },
  ],
  tabOrder: ["comments", "activity"],
  tabGroups: {
    comments: ["comments", "activity"],
  },
  propertyGroups: {
    g1: {
      fold: "open",
      view: "card",
      background: "gradient",
      orientation: "horizontal",
      backgroundColor: "green",
      backgroundOpacity: 50,
    },
    g2: {
      icon: "lucide:info",
      view: "card",
      titleKey: "details",
      accent: "gray",
      iconColor: "onSurface",
      background: "tint",
      titleColor: "onSurface",
      orientation: "vertical",
      backgroundColor: "onSurface",
      backgroundOpacity: 20,
    },
    g3: {
      icon: "lucide:clock",
      view: "card",
      titleKey: "planning",
      accent: "gray",
      iconColor: "purple",
      background: "tint",
      orientation: "vertical",
      backgroundOpacity: 50,
    },
  },
};

/**
 * The compact layout every issue starts with (a narrow panel, a tablet, a
 * phone), until one is saved — taken from the Web App project's. One
 * column: the banners, the title and attachments, assignee, status, type
 * and priority as a pinned group, description, sub-issues and relations,
 * story points, estimate and due date as "Planung", labels, and comments,
 * activity and the issue's details as tabs. Separate from the wide one:
 * saving that never changes this (`readIssueLayout`).
 */
export const DEFAULT_COMPACT_ISSUE_LAYOUT: IssueLayout = {
  fields: [
    {
      field: "blockers",
      config: {
        view: "banner",
      },
      region: "main",
      background: "gradient",
      titleColor: "red",
      gradientColor: "red",
      backgroundColor: "red",
      backgroundOpacity: 30,
    },
    {
      field: "parent",
      accent: "amber",
      config: {
        view: "banner",
      },
      region: "main",
      background: "gradient",
      gradientColor: "amber",
      backgroundColor: "amber",
      backgroundOpacity: 30,
    },
    {
      field: "title",
      region: "main",
    },
    {
      field: "attachments",
      accent: "lime",
      config: {
        view: "card",
      },
      region: "main",
      backgroundOpacity: 50,
    },
    {
      field: "type",
      group: "g1",
      region: "sidebar",
    },
    {
      field: "status",
      group: "g1",
      region: "sidebar",
    },
    {
      field: "priority",
      group: "g1",
      region: "sidebar",
    },
    {
      field: "assignee",
      group: "g1",
      region: "sidebar",
      backgroundOpacity: 20,
    },
    {
      field: "description",
      accent: "blue",
      config: {
        view: "card",
      },
      region: "sidebar",
      backgroundOpacity: 40,
    },
    {
      field: "subIssues",
      accent: "teal",
      config: {
        view: "card",
      },
      region: "sidebar",
    },
    {
      field: "relations",
      accent: "green",
      config: {
        view: "card",
      },
      region: "sidebar",
    },
    {
      field: "dueDate",
      group: "g3",
      config: {
        valueColor: true,
      },
      region: "main",
      iconColor: "gray",
      titleColor: "gray",
    },
    {
      field: "storyPoints",
      group: "g3",
      region: "main",
    },
    {
      field: "estimateHours",
      group: "g3",
      region: "main",
    },
    {
      field: "labels",
      accent: "amber",
      config: {
        view: "card",
      },
      region: "main",
    },
    {
      field: "comments",
      region: "comments",
    },
    {
      field: "activity",
      region: "activity",
    },
    {
      field: "updated",
      group: "g2",
      region: "tab:project",
    },
    {
      field: "created",
      group: "g2",
      accent: "onSurface",
      region: "tab:project",
    },
    {
      field: "creator",
      group: "g2",
      accent: "onSurface",
      region: "tab:project",
    },
    {
      field: "project",
      group: "g2",
      accent: "onSurface",
      region: "tab:project",
    },
    {
      field: "updatedBy",
      group: "g2",
      region: "tab:project",
    },
  ],
  tabIcons: {
    "tab:project": "lucide:info",
  },
  tabNames: {
    "tab:project": "Details",
  },
  tabOrder: ["comments", "activity", "tab:project"],
  tabGroups: {
    comments: ["comments", "activity", "tab:project"],
  },
  propertyGroups: {
    g1: {
      pin: true,
      accent: "green",
      background: "gradient",
      orientation: "horizontal",
      backgroundColor: "green",
      backgroundOpacity: 50,
    },
    g2: {
      background: "tint",
      orientation: "vertical",
    },
    g3: {
      icon: "lucide:clock",
      view: "card",
      titleKey: "planning",
      accent: "purple",
      background: "tint",
      orientation: "horizontal",
      backgroundColor: "gray",
      backgroundOpacity: 20,
    },
  },
};

/** The standard layout of a variant. */
export function defaultIssueLayout(variant: IssueLayoutVariant): IssueLayout {
  return variant === "compact"
    ? DEFAULT_COMPACT_ISSUE_LAYOUT
    : DEFAULT_ISSUE_LAYOUT;
}

/** An insight about a field the project switched off has nothing to say. */
const INSIGHT_NEEDS: Partial<
  Record<IssueInsight | IssueCustomKind, DetailFieldKey>
> = {
  blockers: "relations",
  parent: "relations",
  progress: "relations",
  family: "relations",
  countdown: "dueDate",
};

export function isIssueLayoutFieldVisible(
  field: IssueLayoutField,
  /** The project's fields, its custom ones as `cf:<id>` among them. */
  visibleFields: ReadonlySet<string>,
): boolean {
  // Another project's field, or one this project switched off.
  if (isIssueCustomFieldWidget(field)) return visibleFields.has(field);
  if (isIssueAddedField(field)) {
    const needs = INSIGHT_NEEDS[issueAddedKind(field)];
    return !needs || visibleFields.has(needs);
  }
  const base = issueBaseField(field);
  return (
    isIssueDivider(field) ||
    isIssueMetaField(base) ||
    base === "title" ||
    isDiscussionField(base) ||
    visibleFields.has(
      (base === "subIssues" ? "relations" : base) as DetailFieldKey,
    )
  );
}

/**
 * The project field a widget shows, when the project can switch that field
 * off (BARY-31) — sub-issues go with relations. Unset for everything that
 * is always there.
 */
export function issueProjectField(
  field: IssueLayoutField,
): DetailFieldKey | undefined {
  if (
    isIssueAddedField(field) ||
    isIssueDivider(field) ||
    isIssueCustomFieldWidget(field)
  )
    return;
  const base = issueBaseField(field);
  const key = base === "subIssues" ? "relations" : base;
  return CONFIGURABLE_DETAIL_FIELDS.find((each) => each.key === key)?.key;
}

/** A custom field's name is its own: this is only what stands in for it
 *  (`issueFieldName`). */
export function issueLayoutFieldMessage(field: IssueLayoutField) {
  if (isIssueDivider(field)) return "issueLayout.divider" as const;
  if (isIssueCustomFieldWidget(field)) return "customFields.title" as const;
  if (isIssueAddedField(field))
    return `issueWidgets.name_${issueAddedKind(field)}` as const;
  const base = issueBaseField(field) as IssueBuiltinField;
  if (base === "comments") return "comments.title";
  if (base === "activity") return "issueActivity.title";
  if (base === "subIssues") return "relations.subIssues";
  if (base === "relations" || base === "attachments")
    return `${base}.title` as const;
  return `fields.${base}` as const;
}

/**
 * Moves a field to `region`, in front of `before` (or to the end).
 *
 * `group` decides the property group it lands in: a group id joins that
 * group, `null` leaves every group. Left out, a field keeps its group only
 * when it moves next to another member of it (keyboard steps inside a
 * group), and leaves it otherwise.
 */
export function moveIssueLayoutField(
  layout: IssueLayout,
  field: IssueLayoutField,
  region: IssueLayoutRegion,
  before?: IssueLayoutField,
  group?: string | null,
): IssueLayout {
  if (field === before) return layout;
  // A divider separates widgets of an area; a tab is already separated.
  if (isIssueDivider(field) && isIssueLayoutTab(region)) return layout;
  const from = layout.fields.find((entry) => entry.field === field)?.region;
  const source = leftTabGroup(layout, from, region);
  if (source) layout = gatherTabGroup(layout, source.tabs);
  const current = layout.fields.find((entry) => entry.field === field);
  const neighbor = layout.fields.find((entry) => entry.field === before);
  const nextGroup = !canJoinIssuePropertyGroup(field)
    ? undefined
    : group === undefined
      ? current?.group && neighbor?.group === current.group
        ? current.group
        : undefined
      : (group ?? undefined);
  if (
    !before &&
    nextGroup === current?.group &&
    isIssueLayoutTab(region) &&
    layout.fields.findLast((entry) => entry.region === region)?.field === field
  )
    return layout;
  const fields = layout.fields.filter((entry) => entry.field !== field);
  const insert = fields.findIndex((entry) => entry.field === before);
  const tabGroup = Object.values(layout.tabGroups ?? {}).find(
    (tabs) => isIssueLayoutTab(region) && tabs?.includes(region),
  );
  const groupEnd =
    tabGroup &&
    fields.findLastIndex(
      (entry) =>
        isIssueLayoutTab(entry.region) && tabGroup.includes(entry.region),
    );
  const index =
    insert >= 0
      ? insert
      : groupEnd != null && groupEnd >= 0
        ? groupEnd + 1
        : fields.length;
  const { group: _, ...kept } = current ?? { field, region };
  fields.splice(index, 0, {
    ...kept,
    field,
    region,
    ...(nextGroup && { group: nextGroup }),
  });
  return dissolveLoneTab(
    normalizeIssuePropertyGroups({
      ...layout,
      fields,
      tabOrder: issueLayoutTabs(layout),
    }),
    source,
  );
}

/** The tab group inside the main column that a move from `from` to `to`
 *  takes something out of. */
function leftTabGroup(
  layout: IssueLayout,
  from: IssueLayoutRegion | undefined,
  to: IssueLayoutRegion,
) {
  if (!from || !isIssueLayoutTab(from)) return;
  const group = issueLayoutTabGroups(layout).find(({ tabs }) =>
    tabs.includes(from),
  );
  if (!group || group.id === "discussion") return;
  if (isIssueLayoutTab(to) && group.tabs.includes(to)) return;
  return { id: group.id, tabs: group.tabs };
}

/**
 * Lines a tab group's fields up at its place, the first one's. The group
 * stands where its first field is, so without this it would jump down when
 * that very field leaves.
 */
function gatherTabGroup(
  layout: IssueLayout,
  tabs: readonly IssueLayoutTab[],
): IssueLayout {
  const member = ({ region }: IssueLayoutFieldEntry) =>
    isIssueLayoutTab(region) && tabs.includes(region);
  const first = layout.fields.findIndex(member);
  if (first < 0) return layout;
  return {
    ...layout,
    fields: [
      ...layout.fields.slice(0, first),
      ...layout.fields.filter(member),
      ...layout.fields.slice(first).filter((entry) => !member(entry)),
    ],
  };
}

/** A single tab is no tab bar: what is left of the group becomes ordinary
 *  widgets again, in the column the group stood in. */
function dissolveLoneTab(
  layout: IssueLayout,
  source: { id: IssueLayoutTab; tabs: IssueLayoutTab[] } | undefined,
): IssueLayout {
  if (!source) return layout;
  const used = source.tabs.filter((tab) =>
    layout.fields.some(({ region }) => region === tab),
  );
  if (used.length > 1) return layout;
  const column = issueTabGroupColumn(layout, source.id);
  const { [source.id]: _group, ...tabGroups } = layout.tabGroups ?? {};
  const { [source.id]: _look, ...tabLooks } = layout.tabLooks ?? {};
  const { tabLooks: _old, ...base } = layout;
  const tabNames = Object.fromEntries(
    Object.entries(layout.tabNames ?? {}).filter(([tab]) => tab !== used[0]),
  );
  const tabIcons = Object.fromEntries(
    Object.entries(layout.tabIcons ?? {}).filter(([tab]) => tab !== used[0]),
  );
  return normalizeIssuePropertyGroups({
    ...base,
    fields: layout.fields.map((entry) =>
      entry.region === used[0] ? { ...entry, region: column } : entry,
    ),
    tabGroups,
    ...(layout.tabNames && { tabNames }),
    ...(layout.tabIcons && { tabIcons }),
    ...(layout.tabOrder && {
      tabOrder: layout.tabOrder.filter((tab) => tab !== used[0]),
    }),
    ...(Object.keys(tabLooks).length && { tabLooks }),
  });
}

export function addIssueLayoutTab(
  layout: IssueLayout,
  field: IssueLayoutField,
  tab: IssueLayoutTab,
  before?: IssueLayoutTab,
  groupId?: IssueLayoutTab,
) {
  if (isIssueDivider(field)) return layout;
  const tabGroups = compactIssueTabGroups(layout);
  if (groupId) tabGroups[groupId] = [...(tabGroups[groupId] ?? []), tab];
  const withGroup =
    groupId || layout.tabGroups ? { ...layout, tabGroups } : layout;
  return moveIssueLayoutTab(
    moveIssueLayoutField(withGroup, field, tab),
    tab,
    before,
  );
}

function compactIssueTabGroups(layout: IssueLayout) {
  return Object.fromEntries(
    issueLayoutTabGroups(layout)
      .filter(({ id }) => id !== "discussion")
      .map(({ id, tabs }) => [id, tabs]),
  ) as NonNullable<IssueLayout["tabGroups"]>;
}

export function groupIssueLayoutFields(
  layout: IssueLayout,
  field: IssueLayoutField,
  target: IssueLayoutField,
) {
  const destination = layout.fields.find((entry) => entry.field === target);
  if (
    field === target ||
    !destination ||
    !canGroupIssueLayoutField(field) ||
    !canGroupIssueLayoutField(target)
  )
    return layout;

  const tab = nextIssueLayoutTab(layout, field);
  if (isIssueLayoutTab(destination.region)) {
    const targetTab = destination.region;
    const group = issueLayoutTabGroups(layout).find(({ tabs }) =>
      tabs.includes(targetTab),
    );
    return addIssueLayoutTab(
      layout,
      field,
      tab,
      undefined,
      group?.id === "discussion" ? undefined : group?.id,
    );
  }
  const targetTab = nextIssueLayoutTab(layout, target);
  // In the sidebar the new tab group stays there.
  const sidebar = destination.region === "sidebar";
  const grouped = {
    ...layout,
    fields: layout.fields.map((entry) =>
      entry.field === target ? { ...entry, region: targetTab } : entry,
    ),
    tabGroups: { ...compactIssueTabGroups(layout), [targetTab]: [targetTab] },
    ...(sidebar && {
      tabLooks: {
        ...layout.tabLooks,
        [targetTab]: { ...layout.tabLooks?.[targetTab], column: "sidebar" },
      },
    }),
  } satisfies IssueLayout;
  return addIssueLayoutTab(grouped, field, tab, undefined, targetTab);
}

export function moveIssueTabFields(
  layout: IssueLayout,
  tab: IssueLayoutTab,
  region: Exclude<IssueLayoutRegion, IssueLayoutTab>,
  before?: IssueLayoutField,
): IssueLayout {
  const source = leftTabGroup(layout, tab, region);
  if (source) layout = gatherTabGroup(layout, source.tabs);
  const moved = layout.fields.filter((field) => field.region === tab);
  if (!moved.length) return layout;
  const fields = layout.fields.filter((field) => field.region !== tab);
  const insert = fields.findIndex((field) => field.field === before);
  fields.splice(
    insert < 0 ? fields.length : insert,
    0,
    ...moved.map((field) => ({ ...field, region })),
  );
  return dissolveLoneTab({ ...layout, fields }, source);
}

/**
 * Moves a tab from its bar into another one: into the discussion or an
 * inline group (`groupId`), in front of `before` there.
 */
export function moveIssueTabToGroup(
  layout: IssueLayout,
  tab: IssueLayoutTab,
  groupId: IssueLayoutTab | "discussion",
  before?: IssueLayoutTab,
): IssueLayout {
  const groups = issueLayoutTabGroups(layout);
  const source = groups.find(({ tabs }) => tabs.includes(tab));
  const target = groups.find(({ id }) => id === groupId);
  if (!source || !target || source.id === target.id) return layout;

  // Both groups keep their places: each stands where its first field is.
  let next = layout;
  if (source.id !== "discussion") next = gatherTabGroup(next, source.tabs);
  const tabGroups = compactIssueTabGroups(next);
  const left =
    source.id === "discussion"
      ? undefined
      : { id: source.id, tabs: source.tabs.filter((id) => id !== tab) };
  if (left) tabGroups[left.id] = left.tabs;
  if (target.id !== "discussion") {
    next = gatherTabGroup(next, target.tabs);
    tabGroups[target.id] = [...target.tabs, tab];
    const moving = next.fields.filter(({ region }) => region === tab);
    const fields = next.fields.filter(({ region }) => region !== tab);
    const last = fields.findLastIndex(
      ({ region }) => isIssueLayoutTab(region) && target.tabs.includes(region),
    );
    fields.splice(last + 1, 0, ...moving);
    next = { ...next, fields };
  }
  next = moveIssueLayoutTab({ ...next, tabGroups }, tab, before);
  return dissolveLoneTab(next, left);
}

/**
 * The discussion (comments, activity and the tabs added to them) is an
 * implicit group below the grid. While arranging it is a group like any other:
 * it stands where its widgets are, last as before, and keeps its look.
 * Nothing is written until the layout is saved.
 */
export function withDiscussionGroup(layout: IssueLayout): IssueLayout {
  const discussion = issueLayoutTabGroups(layout).find(
    ({ id }) => id === "discussion",
  );
  if (!discussion || discussion.tabs.length < 2) return layout;
  const id = discussion.tabs[0];
  const inGroup = ({ region }: IssueLayout["fields"][number]) =>
    isIssueLayoutTab(region) && discussion.tabs.includes(region);
  const { discussion: look, ...tabLooks } = layout.tabLooks ?? {};
  return {
    ...layout,
    fields: [
      ...layout.fields.filter((entry) => !inGroup(entry)),
      ...layout.fields.filter(inGroup),
    ],
    tabGroups: { ...compactIssueTabGroups(layout), [id]: discussion.tabs },
    ...((look || Object.keys(tabLooks).length) && {
      tabLooks: look ? { ...tabLooks, [id]: look } : tabLooks,
    }),
  };
}

/** Breaks a tab group up: the widgets of its tabs land where the group
 * stood, in its column, in tab order. */
export function dissolveIssueTabGroup(
  layout: IssueLayout,
  groupId: IssueLayoutTab,
): IssueLayout {
  const group = issueLayoutTabGroups(layout).find(({ id }) => id === groupId);
  if (!group) return layout;
  const members = group.tabs.flatMap((tab) =>
    layout.fields.filter(({ region }) => region === tab),
  );
  const first = layout.fields.findIndex((entry) => members.includes(entry));
  const fields = layout.fields.filter((entry) => !members.includes(entry));
  const column = issueTabGroupColumn(layout, groupId);
  fields.splice(
    first < 0 ? fields.length : first,
    0,
    ...members.map((entry) => ({ ...entry, region: column })),
  );
  const without = <T>(record: Record<string, T> | undefined, keys: string[]) =>
    record
      ? Object.fromEntries(
          Object.entries(record).filter(([key]) => !keys.includes(key)),
        )
      : undefined;
  const { tabGroups, tabLooks, tabNames, tabIcons, tabOrder, ...base } = layout;
  const gone = [groupId, ...group.tabs];
  const nextGroups = without(tabGroups, [groupId]);
  const nextLooks = without(tabLooks, [groupId]);
  const nextNames = without(tabNames, gone);
  const nextIcons = without(tabIcons, gone);
  return normalizeIssuePropertyGroups({
    ...base,
    fields,
    ...(nextGroups && { tabGroups: nextGroups }),
    ...(nextLooks && Object.keys(nextLooks).length && { tabLooks: nextLooks }),
    ...(nextNames && Object.keys(nextNames).length && { tabNames: nextNames }),
    ...(nextIcons && Object.keys(nextIcons).length && { tabIcons: nextIcons }),
    ...(tabOrder && {
      tabOrder: tabOrder.filter((tab) => !gone.includes(tab)),
    }),
  });
}

export function moveIssueLayoutTab(
  layout: IssueLayout,
  tab: IssueLayoutTab,
  before?: IssueLayoutTab,
): IssueLayout {
  const tabs = issueLayoutTabs(layout);
  if (
    tab === before ||
    !tabs.includes(tab) ||
    (before && !tabs.includes(before))
  )
    return layout;
  const tabOrder = tabs.filter((id) => id !== tab);
  tabOrder.splice(before ? tabOrder.indexOf(before) : tabOrder.length, 0, tab);
  return { ...layout, tabOrder };
}

export function restoreIssueLayoutField(
  layout: IssueLayout,
  field: IssueLayoutField,
  saved?: IssueLayout,
): IssueLayout {
  const restored = placeRestoredField(layout, field, saved);
  const look = saved?.fields.find((entry) => entry.field === field);
  if (restored === layout || !look) return restored;
  const { field: _field, region: _region, group: _group, ...saving } = look;
  return updateIssueWidget(restored, field, saving);
}

function placeRestoredField(
  layout: IssueLayout,
  field: IssueLayoutField,
  saved?: IssueLayout,
): IssueLayout {
  if (layout.fields.some((entry) => entry.field === field)) return layout;
  const reference = saved?.fields.some((entry) => entry.field === field)
    ? saved
    : DEFAULT_ISSUE_LAYOUT;
  const original = reference.fields.find((entry) => entry.field === field);
  // A custom field with no place of its own joins the others.
  if (!original)
    return isIssueCustomFieldWidget(field)
      ? joinIssueCustomFieldGroup(layout, [field])
      : layout;

  const neighbors = reference.fields.filter(
    (entry) => entry.region === original.region,
  );
  const present = layout.fields.filter(
    (entry) => entry.region === original.region,
  );
  const index = neighbors.indexOf(original);
  let before = neighbors
    .slice(index + 1)
    .find((entry) => present.some(({ field }) => field === entry.field))?.field;
  const region = original.region;
  const existingTabs = issueLayoutTabs(layout);
  if (!isIssueLayoutTab(region) || existingTabs.includes(region)) {
    return moveIssueLayoutField(layout, field, region, before);
  }
  const referenceGroups = issueLayoutTabGroups(reference);
  const group = referenceGroups.find(({ tabs }) => tabs.includes(region));
  let destination = layout;
  if (group && group.id !== "discussion") {
    const tabGroups = compactIssueTabGroups(layout);
    if (!tabGroups[group.id]) {
      const anchor = reference.fields.findIndex(
        ({ region }) => isIssueLayoutTab(region) && group.tabs.includes(region),
      );
      const inlineTabs = Object.values(tabGroups).flat();
      const mainFields = new Set(
        layout.fields
          .filter(
            ({ region }) =>
              region === "main" ||
              (isIssueLayoutTab(region) && inlineTabs.includes(region)),
          )
          .map(({ field }) => field),
      );
      before ??= reference.fields
        .slice(anchor + 1)
        .find(({ field }) => mainFields.has(field))?.field;
    }
    tabGroups[group.id] = [...(tabGroups[group.id] ?? []), region];
    destination = { ...layout, tabGroups };
  }
  const restored = moveIssueLayoutField(destination, field, region, before);
  const referenceTabs = group?.tabs ?? issueLayoutTabs(reference);
  const next = referenceTabs
    .slice(referenceTabs.indexOf(region) + 1)
    .find((id) => existingTabs.includes(id));
  return moveIssueLayoutTab(restored, region, next);
}

export function sameIssueLayout(a: IssueLayout, b: IssueLayout): boolean {
  // The discussion counts as the group it becomes while arranging.
  a = withDiscussionGroup(a);
  b = withDiscussionGroup(b);
  const aTabs = issueLayoutTabs(a);
  const groups = (layout: IssueLayout) =>
    issueLayoutTabGroups(layout)
      .filter(({ tabs }) => tabs.length)
      .map(({ id, tabs }) => [id, ...tabs].join(","))
      .sort()
      .join("|");
  if (groups(a) !== groups(b)) return false;
  const tabLooks = (layout: IssueLayout) =>
    issueLayoutTabGroups(layout)
      .filter(({ tabs }) => tabs.length)
      .map(({ id }) => `${id}=${tabLookSignature(layout.tabLooks?.[id])}`)
      .sort()
      .join("|");
  if (tabLooks(a) !== tabLooks(b)) return false;
  const names = (layout: IssueLayout) =>
    issueLayoutTabs(layout)
      .map((tab) => `${tab}=${layout.tabNames?.[tab] ?? ""}`)
      .sort()
      .join("|");
  if (names(a) !== names(b)) return false;
  const icons = (layout: IssueLayout) =>
    issueLayoutTabs(layout)
      .map((tab) => `${tab}=${layout.tabIcons?.[tab] ?? ""}`)
      .sort()
      .join("|");
  if (icons(a) !== icons(b)) return false;
  // Groups compare by their members and settings, not by their ids.
  const propertyGroups = (layout: IssueLayout) =>
    layout.fields
      .filter((entry) => entry.group)
      .map(({ field, group = "" }) => {
        const first = layout.fields.find((entry) => entry.group === group);
        const config = layout.propertyGroups?.[group];
        return `${field}@${first?.field}:${groupSignature(config)}`;
      })
      .join("|");
  if (propertyGroups(a) !== propertyGroups(b)) return false;
  const looks = (layout: IssueLayout) =>
    layout.fields
      .map(
        (entry) =>
          `${entry.field}=${lookSignature(entry)}:${configSignature(entry.config)}`,
      )
      .sort()
      .join("|");
  if (looks(a) !== looks(b)) return false;
  const mainOrder = (layout: IssueLayout) => {
    const inline = issueLayoutTabGroups(layout).filter(
      ({ id }) => id !== "discussion",
    );
    return [
      ...new Set(
        layout.fields.flatMap(({ field, region }) => {
          if (region === "main") return [field];
          const group = inline.find(
            ({ tabs }) => isIssueLayoutTab(region) && tabs.includes(region),
          );
          return group ? [group.id] : [];
        }),
      ),
    ].join(",");
  };
  if (mainOrder(a) !== mainOrder(b)) return false;
  return (["main", "sidebar", ...aTabs] as const).every((region) => {
    const fields = (layout: IssueLayout) =>
      layout.fields
        .filter((entry) => entry.region === region)
        .map(({ field }) => field);
    return fields(a).join(",") === fields(b).join(",");
  });
}

/**
 * Restores group invariants after any change: each member names an existing
 * group and is eligible for membership. The members of a
 * group share the region of the first one and follow it directly, and a
 * group without members is gone.
 */
export function normalizeIssuePropertyGroups(layout: IssueLayout): IssueLayout {
  const groups = layout.propertyGroups ?? {};
  const members = new Map<string, IssueLayout["fields"]>();
  for (const entry of layout.fields) {
    if (
      !entry.group ||
      !groups[entry.group] ||
      !canJoinIssuePropertyGroup(entry.field)
    )
      continue;
    const list = members.get(entry.group) ?? [];
    list.push(entry);
    members.set(entry.group, list);
  }
  const fields: IssueLayout["fields"] = [];
  for (const entry of layout.fields) {
    const group = entry.group ? members.get(entry.group) : undefined;
    // Only a valid member counts; anyone else just loses the reference.
    if (!group?.includes(entry)) {
      if (entry.group) {
        const { group: _, ...rest } = entry;
        fields.push(rest);
      } else fields.push(entry);
      continue;
    }
    if (group[0] !== entry) continue;
    const region = entry.region;
    for (const member of group) fields.push({ ...member, region });
  }
  const live = Object.fromEntries(
    Object.entries(groups).filter(([id]) => members.has(id)),
  );
  const changed =
    fields.length !== layout.fields.length ||
    fields.some((entry, index) => {
      const old = layout.fields[index];
      return (
        entry.field !== old.field ||
        entry.region !== old.region ||
        entry.group !== old.group
      );
    }) ||
    Object.keys(live).length !== Object.keys(groups).length;
  if (!changed) return layout;
  const { propertyGroups: _, ...base } = layout;
  return Object.keys(live).length
    ? { ...base, fields, propertyGroups: live }
    : { ...base, fields };
}

export function issuePropertyGroupMembers(layout: IssueLayout, id: string) {
  return layout.fields.filter((entry) => entry.group === id);
}

/**
 * Puts a widget into a group as its last member. An existing widget
 * elsewhere on the page is copied before it is added.
 */
export function addIssuePropertyToGroup(
  layout: IssueLayout,
  added: IssueLayoutField,
  id: string,
): IssueLayout {
  if (!canJoinIssuePropertyGroup(added)) return layout;
  const members = issuePropertyGroupMembers(layout, id);
  const last = members.at(-1);
  if (!last || members.some((entry) => entry.field === added)) return layout;
  // A custom field shows once: it moves over instead.
  const elsewhere =
    !isIssueCustomFieldWidget(added) &&
    layout.fields.some((entry) => entry.field === added && entry.group !== id);
  const copied = elsewhere
    ? copyIssueLayoutFields(layout, [added])
    : { layout, fields: [added] };
  const field = copied.fields[0];
  if (elsewhere && field === added) return layout;
  layout = copied.layout;
  const current = layout.fields.find((entry) => entry.field === field);
  const { group: _, ...kept } = current ?? { field, region: last.region };
  const fields = layout.fields.filter((entry) => entry.field !== field);
  fields.splice(fields.indexOf(last) + 1, 0, {
    ...kept,
    region: last.region,
    group: id,
  });
  return normalizeIssuePropertyGroups({ ...layout, fields });
}

/**
 * Takes a widget out of its group; it stays in the layout, right after
 * the group. The last member stays: a group without members is ungrouped
 * instead (`ungroupIssueProperties`).
 */
export function removeIssuePropertyFromGroup(
  layout: IssueLayout,
  field: IssueLayoutField,
): IssueLayout {
  const entry = layout.fields.find((other) => other.field === field);
  if (!entry?.group) return layout;
  const members = issuePropertyGroupMembers(layout, entry.group);
  if (members.length < 2) return layout;
  const { group: _, ...kept } = entry;
  const fields = layout.fields.filter((other) => other !== entry);
  const last = members.filter((other) => other !== entry).at(-1);
  fields.splice(last ? fields.indexOf(last) + 1 : fields.length, 0, kept);
  return normalizeIssuePropertyGroups({ ...layout, fields });
}

/** Moves a widget one place up or down within its group. */
export function stepIssuePropertyInGroup(
  layout: IssueLayout,
  field: IssueLayoutField,
  by: -1 | 1,
): IssueLayout {
  const entry = layout.fields.find((other) => other.field === field);
  if (!entry?.group) return layout;
  const members = issuePropertyGroupMembers(layout, entry.group);
  const other = members[members.indexOf(entry) + by];
  if (!other) return layout;
  const fields = [...layout.fields];
  const a = fields.indexOf(entry);
  const b = fields.indexOf(other);
  [fields[a], fields[b]] = [fields[b], fields[a]];
  return { ...layout, fields };
}

function nextIssuePropertyGroupId(layout: IssueLayout) {
  const taken = new Set(Object.keys(layout.propertyGroups ?? {}));
  let index = 1;
  while (taken.has(`g${index}`)) index += 1;
  return `g${index}`;
}

/**
 * Bundles `field` with `target`: into the target's group when it has one,
 * otherwise into a new group at the target's place. A new group lays its
 * properties out side by side, except in the narrow sidebar.
 */
export function groupIssueLayoutProperties(
  layout: IssueLayout,
  field: IssueLayoutField,
  target: IssueLayoutField,
): IssueLayout {
  const destination = layout.fields.find((entry) => entry.field === target);
  if (
    field === target ||
    !destination ||
    issueLayoutFieldKind(field) !== "property" ||
    issueLayoutFieldKind(target) !== "property"
  )
    return layout;
  const id = destination.group ?? nextIssuePropertyGroupId(layout);
  const propertyGroups = {
    ...layout.propertyGroups,
    [id]: layout.propertyGroups?.[id] ?? {
      orientation:
        destination.region === "sidebar"
          ? ("vertical" as const)
          : ("horizontal" as const),
    },
  };
  const withTarget = {
    ...layout,
    propertyGroups,
    fields: layout.fields.map((entry) =>
      entry.field === target ? { ...entry, group: id } : entry,
    ),
  };
  const after = withTarget.fields.slice(
    withTarget.fields.findIndex((entry) => entry.field === target) + 1,
  );
  const next = after.find((entry) => entry.field !== field)?.field;
  return moveIssueLayoutField(withTarget, field, destination.region, next, id);
}

/** Moves a whole group, its members in their order, in front of `before`. */
export function moveIssuePropertyGroup(
  layout: IssueLayout,
  id: string,
  region: IssueLayoutRegion,
  before?: IssueLayoutField,
): IssueLayout {
  const from = issuePropertyGroupMembers(layout, id)[0]?.region;
  const source = leftTabGroup(layout, from, region);
  if (source) layout = gatherTabGroup(layout, source.tabs);
  const moved = issuePropertyGroupMembers(layout, id);
  if (!moved.length || moved.some((entry) => entry.field === before))
    return layout;
  const fields = layout.fields.filter((entry) => entry.group !== id);
  const insert = fields.findIndex((entry) => entry.field === before);
  fields.splice(
    insert < 0 ? fields.length : insert,
    0,
    ...moved.map((entry) => ({ ...entry, region })),
  );
  return dissolveLoneTab(
    normalizeIssuePropertyGroups({
      ...layout,
      fields,
      tabOrder: issueLayoutTabs(layout),
    }),
    source,
  );
}

/**
 * Moves a whole tab group, with every field of its tabs, to stand before
 * `before` in its column — or in `column` (at the end without `before`).
 * The tabs keep their fields and their order.
 */
export function moveIssueTabGroup(
  layout: IssueLayout,
  id: IssueLayoutTab,
  before?: IssueLayoutField,
  /** The column it goes to; left out, it stays in its own. */
  column?: "main" | "sidebar",
): IssueLayout {
  const tabs = layout.tabGroups?.[id];
  if (!tabs?.length) return layout;
  if (column && column !== issueTabGroupColumn(layout, id)) {
    const { column: _old, ...look } = layout.tabLooks?.[id] ?? {};
    const next = column === "sidebar" ? { ...look, column } : look;
    const { [id]: _look, ...others } = layout.tabLooks ?? {};
    const tabLooks = Object.keys(next).length
      ? { ...others, [id]: next }
      : others;
    const { tabLooks: _all, ...base } = layout;
    layout = Object.keys(tabLooks).length ? { ...base, tabLooks } : base;
  }
  const moved = layout.fields.filter(
    (entry) => isIssueLayoutTab(entry.region) && tabs.includes(entry.region),
  );
  if (!moved.length || moved.some((entry) => entry.field === before))
    return layout;
  const fields = layout.fields.filter((entry) => !moved.includes(entry));
  const insert = fields.findIndex((entry) => entry.field === before);
  fields.splice(insert < 0 ? fields.length : insert, 0, ...moved);
  return { ...layout, fields };
}

/** A patch where a key set to `undefined` returns to the default. */
export type IssuePropertyGroupPatch = Partial<IssuePropertyGroup>;

/** Changes a group's layout or look; an empty title removes it. */
export function updateIssuePropertyGroup(
  layout: IssueLayout,
  id: string,
  patch: IssuePropertyGroupPatch,
): IssueLayout {
  const group = layout.propertyGroups?.[id];
  if (!group) return layout;
  const next = cleanGroup({
    ...group,
    ...patch,
    orientation: patch.orientation ?? group.orientation,
  });
  if (groupSignature(next) === groupSignature(group)) return layout;
  return {
    ...layout,
    propertyGroups: { ...layout.propertyGroups, [id]: next },
  };
}

/** Changes a tab group's look; a key set to `undefined` resets it. */
export function updateIssueTabGroup(
  layout: IssueLayout,
  id: string,
  patch: IssueTabGroupLook,
): IssueLayout {
  const current = layout.tabLooks?.[id];
  const next = cleanTabLook({ ...current, ...patch });
  if (tabLookSignature(next) === tabLookSignature(current)) return layout;
  const { [id]: _, ...others } = layout.tabLooks ?? {};
  const tabLooks = Object.keys(next).length
    ? { ...others, [id]: next }
    : others;
  const { tabLooks: _old, ...base } = layout;
  return Object.keys(tabLooks).length ? { ...base, tabLooks } : base;
}

/** Changes how one widget looks; a key set to `undefined` resets it. */
export function updateIssueWidget(
  layout: IssueLayout,
  field: IssueLayoutField,
  patch: IssueWidgetLook & { config?: IssueWidgetConfig },
): IssueLayout {
  const current = layout.fields.find((entry) => entry.field === field);
  if (!current) return layout;
  const { region, group, config, ...look } = current;
  const { config: changes, ...lookPatch } = patch;
  const next = cleanLook(
    { ...look, ...lookPatch },
    issueWidgetSizes(field),
    defaultIssueWidgetSize(field),
  );
  const content = storedConfig({ ...config, ...changes });
  if (
    lookSignature(next) === lookSignature(current) &&
    configSignature(content.config) === configSignature(config)
  )
    return layout;
  return {
    ...layout,
    fields: layout.fields.map((entry) =>
      entry === current
        ? { field, region, ...(group && { group }), ...content, ...next }
        : entry,
    ),
  };
}

/**
 * One step earlier or later within an area. A property group counts as one
 * block: others step over it as a whole, a member steps within it and leaves
 * it past either end. Fields the project hides are skipped.
 */
export function stepIssueLayoutField(
  layout: IssueLayout,
  field: IssueLayoutField,
  by: -1 | 1,
  visible: (field: IssueLayoutField) => boolean = () => true,
): IssueLayout {
  const current = layout.fields.find((entry) => entry.field === field);
  if (!current) return layout;
  const { region, group } = current;
  const neighbors = layout.fields.filter(
    (entry) => entry.region === region && visible(entry.field),
  );
  const move = (before: IssueLayoutField | undefined, into: string | null) =>
    moveIssueLayoutField(layout, field, region, before, into);

  if (group) {
    const members = neighbors.filter((entry) => entry.group === group);
    const index = members.indexOf(current);
    const last = neighbors.indexOf(members[members.length - 1]);
    const after = neighbors[last + 1]?.field;
    if (by < 0)
      return index > 0
        ? move(members[index - 1].field, group)
        : move(members[1]?.field ?? after, null);
    return index < members.length - 1
      ? move(members[index + 2]?.field ?? after, group)
      : move(after, null);
  }

  const blocks = neighbors.filter(
    (entry, index) =>
      !entry.group || neighbors[index - 1]?.group !== entry.group,
  );
  const index = blocks.indexOf(current);
  if (!blocks[index + by]) return layout;
  return move(blocks[index + (by < 0 ? -1 : 2)]?.field, null);
}

/** Dissolves a group; its properties stay where they are. */
export function ungroupIssueProperties(
  layout: IssueLayout,
  id: string,
): IssueLayout {
  if (!layout.propertyGroups?.[id]) return layout;
  const { [id]: _, ...rest } = layout.propertyGroups;
  return normalizeIssuePropertyGroups({ ...layout, propertyGroups: rest });
}

/** The id the next divider takes; `undefined` once a layout is full. */
export function nextIssueDivider(
  layout: IssueLayout,
): IssueDividerField | undefined {
  const taken = new Set<string>(layout.fields.map(({ field }) => field));
  for (let index = 1; index <= ISSUE_DIVIDER_MAX; index += 1) {
    const field = `divider-${index}` as const;
    if (!taken.has(field)) return field;
  }
}

/** A new divider at the end of an area. */
export function addIssueDivider(
  layout: IssueLayout,
  region: "main" | "sidebar" = "main",
): IssueLayout {
  const field = nextIssueDivider(layout);
  return field
    ? { ...layout, fields: [...layout.fields, { field, region }] }
    : layout;
}

/** Brings back those of `fields` the layout doesn't show. */
/**
 * The fields a new group, tab group or tab takes: one that is on the page
 * already comes as a version of its own — the next free number of its
 * kind, in the standard look — so it stays where it is; an own content (a
 * notice, links …) keeps what it holds. A removed one comes back itself
 * (`withIssueFields`). New versions start at the end of the main column.
 */
export function copyIssueLayoutFields(
  layout: IssueLayout,
  fields: readonly IssueLayoutField[],
): { layout: IssueLayout; fields: IssueLayoutField[] } {
  let next = layout;
  const placed: IssueLayoutField[] = [];
  for (const field of fields) {
    const entry = next.fields.find((other) => other.field === field);
    // A custom field shows once.
    const copy =
      entry &&
      !isIssueCustomFieldWidget(field) &&
      (isIssueAddedField(field)
        ? nextIssueCustomField(next, issueAddedKind(field))
        : nextIssueCustomField(
            next,
            issueBaseField(field) as IssueBuiltinField,
          ));
    if (!entry || !copy) {
      // Removed, or no number left: the field itself.
      placed.push(field);
      continue;
    }
    next = {
      ...next,
      fields: [
        ...next.fields,
        {
          field: copy,
          region: "main",
          ...(issueCustomKind(field) &&
            entry.config && { config: entry.config }),
        },
      ],
    };
    placed.push(copy);
  }
  return { layout: next, fields: placed };
}

function withIssueFields(
  layout: IssueLayout,
  fields: readonly IssueLayoutField[],
  saved?: IssueLayout,
) {
  return fields.reduce(
    (next, field) => restoreIssueLayoutField(next, field, saved),
    layout,
  );
}

/**
 * A new group of these widgets, where the first one is. Hidden
 * ones come back, ones from another group move over.
 */
export function createIssuePropertyGroup(
  layout: IssueLayout,
  fields: readonly IssueLayoutField[],
  saved?: IssueLayout,
): IssueLayout {
  const members = fields.filter(canJoinIssuePropertyGroup);
  const [first, ...others] = members;
  if (!first) return layout;
  // A fresh widget may have no saved placement to restore.
  let next = addIssueWidget(withIssueFields(layout, members, saved), first);
  const anchor = next.fields.find(({ field }) => field === first);
  if (!anchor) return layout;
  const id = nextIssuePropertyGroupId(next);
  next = normalizeIssuePropertyGroups({
    ...next,
    propertyGroups: {
      ...next.propertyGroups,
      [id]: {
        orientation:
          anchor.region === "sidebar" ? "vertical" : ("horizontal" as const),
      },
    },
    fields: next.fields.map((entry) =>
      entry.field === first ? { ...entry, group: id } : entry,
    ),
  });
  for (const field of others) {
    next = moveIssueLayoutField(next, field, anchor.region, undefined, id);
  }
  return next;
}

/** A new tab group in the main column, one tab for each of these fields. */
export function createIssueTabs(
  layout: IssueLayout,
  fields: readonly IssueLayoutField[],
  saved?: IssueLayout,
): IssueLayout {
  const members = fields.filter(
    (field) => field !== "title" && canGroupIssueLayoutField(field),
  );
  const [first, ...others] = members;
  if (!first || !others.length) return layout;
  let next = withIssueFields(layout, members, saved);
  // Out of wherever they are first, so no tab bar is left half empty.
  for (const field of members) {
    if (next.fields.find((entry) => entry.field === field)?.region !== "main")
      next = moveIssueLayoutField(next, field, "main");
  }
  for (const field of others) {
    next = groupIssueLayoutFields(next, field, first);
  }
  return next;
}

/** The id the next added widget of a kind takes: `notice-1`, `notice-2` …;
 *  for an insight or one of the issue's own fields the first has no number —
 *  `blockers`, `blockers-2` …, `description`, `description-2` …; `undefined`
 *  once the numbers are used up. */
export function nextIssueCustomField(
  layout: IssueLayout,
  kind: IssueCustomKind | IssueInsight,
): IssueAddedField | undefined;
export function nextIssueCustomField(
  layout: IssueLayout,
  kind: IssueBuiltinField,
): IssueLayoutField | undefined;
export function nextIssueCustomField(
  layout: IssueLayout,
  kind: IssueCustomKind | IssueInsight | IssueBuiltinField,
): IssueLayoutField | undefined {
  const taken = new Set<string>(layout.fields.map(({ field }) => field));
  const unnumbered = !(ISSUE_CUSTOM_KINDS as readonly string[]).includes(kind);
  for (let index = 1; index <= ISSUE_CUSTOM_MAX; index += 1) {
    const field = (
      unnumbered && index === 1 ? kind : `${kind}-${index}`
    ) as IssueLayoutField;
    if (!taken.has(field)) return field;
  }
}

/** An added widget at the end of the main column, unless it is there. */
export function addIssueWidget(
  layout: IssueLayout,
  field: IssueLayoutField,
): IssueLayout {
  return layout.fields.some((entry) => entry.field === field)
    ? layout
    : { ...layout, fields: [...layout.fields, { field, region: "main" }] };
}

/** The group custom fields join: the one with their standard name. */
function issueCustomFieldGroup(layout: IssueLayout) {
  return Object.entries(layout.propertyGroups ?? {}).find(
    ([id, group]) =>
      group.titleKey === "customFields" &&
      layout.fields.some((entry) => entry.group === id),
  )?.[0];
}

/**
 * Puts custom fields into their group, as its last members. Without one
 * the group starts as a card — right after the planning group, or else
 * after the last property.
 */
function joinIssueCustomFieldGroup(
  layout: IssueLayout,
  added: readonly IssueCustomFieldWidget[],
): IssueLayout {
  const fields = added.filter(
    (field) => !layout.fields.some((entry) => entry.field === field),
  );
  if (!fields.length) return layout;
  const existing = issueCustomFieldGroup(layout);
  if (existing) {
    const last = issuePropertyGroupMembers(layout, existing).at(-1);
    if (last) {
      const next = [...layout.fields];
      next.splice(
        next.indexOf(last) + 1,
        0,
        ...fields.map((field) => ({
          field,
          region: last.region,
          group: existing,
        })),
      );
      return normalizeIssuePropertyGroups({ ...layout, fields: next });
    }
  }
  const planningId = Object.entries(layout.propertyGroups ?? {}).find(
    ([id, group]) =>
      group.titleKey === "planning" &&
      layout.fields.some((entry) => entry.group === id),
  )?.[0];
  const anchor = planningId
    ? issuePropertyGroupMembers(layout, planningId).at(-1)
    : layout.fields.findLast(
        ({ field, region }) =>
          issueLayoutFieldKind(field) === "property" &&
          !isIssueLayoutTab(region),
      );
  const region: IssueLayoutRegion =
    anchor?.region ??
    (layout.fields.some((entry) => entry.region === "sidebar")
      ? "sidebar"
      : "main");
  const id = nextIssuePropertyGroupId(layout);
  const next = [...layout.fields];
  next.splice(
    anchor ? next.indexOf(anchor) + 1 : next.length,
    0,
    ...fields.map((field) => ({ field, region, group: id })),
  );
  return normalizeIssuePropertyGroups({
    ...layout,
    fields: next,
    propertyGroups: {
      ...layout.propertyGroups,
      // A card in the standard colours: the symbol in its tile, the
      // fields' names and symbols plain.
      [id]: cleanGroup({
        orientation: region === "sidebar" ? "vertical" : "horizontal",
        view: "card",
        titleKey: "customFields",
        icon: "lucide:text-cursor-input",
      }),
    },
  });
}

/**
 * A layout with the workspace's custom fields (`fieldIds`): a field that
 * is new joins the "Custom fields" group, one that is gone leaves. A field
 * taken off the layout stays off (`noCustomFields`). Which of them an issue
 * shows is up to its project (`isIssueLayoutFieldVisible`).
 */
export function withIssueCustomFields(
  layout: IssueLayout,
  fieldIds: readonly string[],
): IssueLayout {
  const known = new Set(fieldIds.map(issueCustomFieldWidget));
  const kept = layout.fields.filter(
    ({ field }) => !isIssueCustomFieldWidget(field) || known.has(field),
  );
  let next =
    kept.length === layout.fields.length
      ? layout
      : normalizeIssuePropertyGroups({ ...layout, fields: kept });
  const skipped = layout.noCustomFields?.filter((field) => known.has(field));
  if (skipped && skipped.length !== layout.noCustomFields?.length) {
    const { noCustomFields: _, ...rest } = next;
    next = skipped.length ? { ...rest, noCustomFields: skipped } : rest;
  }
  const missing = [...known].filter(
    (field) =>
      !kept.some((entry) => entry.field === field) && !skipped?.includes(field),
  );
  return missing.length ? joinIssueCustomFieldGroup(next, missing) : next;
}
