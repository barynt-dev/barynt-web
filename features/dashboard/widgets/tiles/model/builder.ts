import type { IssueFilter } from "@/features/issues/filters/filter";
import { WIDGETS, type WidgetType } from "./catalog";
import type { Widget, WidgetConfig } from "./config";
import {
  type ElementKind,
  elementsOf,
  MIN_SIZE_RANK,
  type WidgetElement,
} from "./elements";

/** The kinds a custom widget is built from — the configurable ones. */
export const BLOCK_TYPES = [
  "kpi",
  "progress",
  "distribution",
  "flow",
  "matrix",
  "issues",
] as const satisfies readonly WidgetType[];

export type BlockType = (typeof BLOCK_TYPES)[number];

/** What a block sets itself — what it counts and how; the widget keeps
 *  title, size, background and accent. Its filter adds to the widget's. */
export type BlockConfig = Pick<
  WidgetConfig,
  | "filter"
  | "metric"
  | "groupBy"
  | "groupBy2"
  | "chart"
  | "measure"
  | "timeBy"
  | "splitBy"
  | "seriesChart"
  | "openOnly"
  | "sort"
  | "labels"
  | "elements"
>;

/** One building block of a custom widget, with its own extras
 *  (`config.elements`). */
export interface WidgetBlock {
  id: string;
  type: BlockType;
  config: BlockConfig;
}

/** What the builder ("New widget") saves — widgets made of blocks. */
export const BUILDER_TYPES = [
  "blocks",
] as const satisfies readonly WidgetType[];

// ─── Blocks and templates (BARY-170) ─────────────────────────────────────────

/** Both filters at once — the widget's and a block's own. */
export function andFilters(
  a: IssueFilter | undefined,
  b: IssueFilter | undefined,
): IssueFilter | undefined {
  if (!a?.rules.length) return b?.rules.length ? b : undefined;
  if (!b?.rules.length) return a;
  return { op: "and", rules: [a, b] };
}

/** A block as a widget of its kind — for its data and its drawing. The
 *  widget's size; the widget's filter and the block's together. */
export function blockWidget(widget: Widget, block: WidgetBlock): Widget {
  return {
    id: block.id,
    type: block.type,
    size: widget.size,
    config: {
      ...block.config,
      filter: andFilters(widget.config.filter, block.config.filter),
      accent: widget.config.accent,
    },
  };
}

/** The blocks a widget draws: all of them from size L up; below, only the
 *  first — there's no room for a second row. */
export function shownBlocks(widget: Widget): WidgetBlock[] {
  const blocks = widget.config.blocks ?? [];
  return MIN_SIZE_RANK[widget.size] >= 2 ? blocks : blocks.slice(0, 1);
}

/** A fresh block of a kind, with its defaults. */
export function newBlock(type: BlockType, id: string): WidgetBlock {
  // A kind's defaults hold no title, background or accent — those are
  // the widget's — so they carry over as they are.
  return { id, type, config: { ...WIDGETS[type].config } as BlockConfig };
}

/** An older custom widget of one kind, as a widget of one block. */
export function toBlocks(widget: Widget): Widget {
  if (!(BLOCK_TYPES as readonly string[]).includes(widget.type)) return widget;
  const {
    title,
    filter,
    background,
    accent,
    backgroundColor,
    gradientColor,
    backgroundOpacity,
    gradientOpacity,
    titleColor,
    iconColor,
    textColor,
    ...rest
  } = widget.config;
  return {
    id: widget.id,
    type: "blocks",
    size: widget.size,
    config: {
      title,
      filter,
      background: background === "fill" ? "tint" : background,
      accent: accent ?? WIDGETS[widget.type].accent,
      backgroundColor,
      gradientColor,
      backgroundOpacity,
      gradientOpacity,
      titleColor,
      iconColor,
      textColor,
      blocks: [
        {
          id: "b1",
          type: widget.type as BlockType,
          config: {
            ...rest,
            elements: rest.elements ?? elementsOf(widget),
          },
        },
      ],
    },
  };
}

/** Templates — a starting set of blocks, freely changed afterwards. */
export const TEMPLATES = [
  "kpi",
  "progress",
  "distribution",
  "flow",
  "matrix",
  "issues",
  "sprint",
  "kpiList",
  "empty",
] as const;

export type TemplateKey = (typeof TEMPLATES)[number];

const ex = (
  kind: ElementKind,
  more: Partial<WidgetElement> = {},
): WidgetElement => ({ id: kind, kind, ...more });

/** The blocks a template starts with; `id` makes each block's id. */
export function templateBlocks(
  key: TemplateKey,
  id: () => string,
): WidgetBlock[] {
  const block = (type: BlockType, config: BlockConfig = {}): WidgetBlock => {
    const fresh = newBlock(type, id());
    return { ...fresh, config: { ...fresh.config, ...config } };
  };
  switch (key) {
    case "empty":
      return [];
    case "sprint":
      return [
        block("progress", { elements: [ex("breakdown"), ex("deadline")] }),
        block("kpi", { metric: "closed", elements: [ex("trend")] }),
        block("issues", {
          sort: "priority",
          elements: [ex("rows", { value: 3 }), ex("col_assignee")],
        }),
      ];
    case "kpiList":
      return [
        block("kpi", { metric: "overdue", elements: [ex("trend")] }),
        block("issues", {
          sort: "dueDate",
          filter: {
            op: "and",
            rules: [{ field: "dueDate", is: "before", value: "today" }],
          },
          elements: [
            ex("rows", { value: 4 }),
            ex("col_dueDate", { style: "relative" }),
          ],
        }),
      ];
    default:
      return [block(key)];
  }
}

/** A fresh custom widget from a template. */
export function templateWidget(
  key: TemplateKey,
  id: () => string,
  keep: WidgetConfig = {},
): Widget {
  return {
    id: "draft",
    type: "blocks",
    size: WIDGETS.blocks.size,
    config: {
      filter: keep.filter,
      accent: keep.accent,
      backgroundColor: keep.backgroundColor,
      gradientColor: keep.gradientColor,
      backgroundOpacity: keep.backgroundOpacity,
      gradientOpacity: keep.gradientOpacity,
      titleColor: keep.titleColor,
      iconColor: keep.iconColor,
      textColor: keep.textColor,
      background: keep.background,
      blocks: templateBlocks(key, id),
    },
  };
}

/** A saved custom widget (BARY-170), as the gallery lists it. */
export interface CustomWidgetEntry {
  id: string;
  name: string;
  widget: Widget;
  shared: boolean;
  /** The viewer built it — may change or delete it. */
  mine: boolean;
}
