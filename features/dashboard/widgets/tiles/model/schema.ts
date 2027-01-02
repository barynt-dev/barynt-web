import { z } from "zod";
import { issueFilterSchema } from "@/features/issues/filters/filter";
import {
  ACCENTS,
  backgroundOpacitySchema,
  PART_COLORS,
} from "@/features/widgets/appearance";
import { normalizeEmbedUrl, normalizeLinkUrl } from "@/lib/richtext/link";
import { BLOCK_TYPES } from "./builder";
import { WIDGET_TYPES, WIDGETS, type WidgetType } from "./catalog";
import {
  ATTENTION_AUDIENCES,
  BACKGROUNDS,
  BURN_VIEWS,
  CUSTOM_FIELD_REF,
  type CustomWidgetField,
  CYCLE_BY,
  CYCLE_VIEWS,
  DISTRIBUTION_CHARTS,
  EMBED_FITS,
  EMBED_KINDS,
  EMBED_REFRESH,
  FLOW_BY,
  GROUP_FIELDS,
  KPI_METRICS,
  LINK_ICONS,
  MEASURES,
  SERIES_CHARTS,
  SHORTCUT_KEYS,
  type ShortcutChoice,
  TIME_BY,
  WIDGET_SIZES,
  WIDGET_SORTS,
  type Widget,
  type WidgetSize,
} from "./config";
import {
  ELEMENT_KINDS,
  ELEMENT_MIN_SIZES,
  ELEMENT_SORTS,
  ELEMENT_STYLES,
} from "./elements";

// ─── Validation ──────────────────────────────────────────────────────────────

/** A built-in grouping, or a custom field by id. */
const groupFieldSchema = z.union([
  z.enum(GROUP_FIELDS),
  z
    .string()
    .regex(CUSTOM_FIELD_REF)
    .transform((f) => f as CustomWidgetField),
]);

const labelsSchema = z
  .object({ legend: z.boolean(), axes: z.boolean(), values: z.boolean() })
  .strict();

const baseConfigShape = z.object({
  title: z.string().trim().max(80).optional(),
  filter: issueFilterSchema.optional(),
  metric: z.enum(KPI_METRICS).optional(),
  groupBy: groupFieldSchema.optional(),
  groupBy2: groupFieldSchema.optional(),
  chart: z.enum(DISTRIBUTION_CHARTS).optional(),
  measure: z
    .union([
      z.enum(MEASURES),
      z
        .string()
        .regex(CUSTOM_FIELD_REF)
        .transform((f) => f as CustomWidgetField),
    ])
    .optional(),
  timeBy: z.enum(TIME_BY).optional(),
  splitBy: groupFieldSchema.optional(),
  seriesChart: z.enum(SERIES_CHARTS).optional(),
  openOnly: z.boolean().optional(),
  sort: z.enum(WIDGET_SORTS).optional(),
  audience: z.enum(ATTENTION_AUDIENCES).optional(),
  labels: labelsSchema.optional(),
  background: z.enum(BACKGROUNDS).optional(),
  accent: z.enum(PART_COLORS).optional(),
  backgroundColor: z.enum(PART_COLORS).optional(),
  gradientColor: z.enum(PART_COLORS).optional(),
  backgroundOpacity: backgroundOpacitySchema.optional(),
  gradientOpacity: backgroundOpacitySchema.optional(),
  titleColor: z.enum(PART_COLORS).optional(),
  iconColor: z.enum(PART_COLORS).optional(),
  textColor: z.enum(PART_COLORS).optional(),
  text: z.string().max(2000).optional(),
  shortcuts: z
    .array(
      z.union([z.enum(SHORTCUT_KEYS), z.string().regex(/^link:[\w-]{1,40}$/)]),
    )
    .max(40)
    .optional()
    .transform((list) => list as ShortcutChoice[] | undefined),
  embedKind: z.enum(EMBED_KINDS).optional(),
  url: z
    .string()
    .max(2000)
    .refine((url) => normalizeEmbedUrl(url) === url)
    .optional(),
  fit: z.enum(EMBED_FITS).optional(),
  refresh: z
    .union(
      EMBED_REFRESH.map((n) => z.literal(n)) as [
        z.ZodLiteral<1>,
        z.ZodLiteral<5>,
        z.ZodLiteral<15>,
      ],
    )
    .optional(),
  links: z
    .array(
      z.object({
        id: z.string().regex(/^[\w-]{1,40}$/),
        label: z.string().trim().min(1).max(60),
        url: z
          .string()
          .max(2000)
          .refine((url) => normalizeLinkUrl(url) === url),
        icon: z.enum(LINK_ICONS).optional(),
      }),
    )
    .max(20)
    .optional(),
  burn: z.enum(BURN_VIEWS).optional(),
  targetDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  cycleBy: z.enum(CYCLE_BY).optional(),
  cycleView: z.enum(CYCLE_VIEWS).optional(),
  flowBy: z.enum(FLOW_BY).optional(),
  hideDone: z.boolean().optional(),
  // Notes used to carry their text here; it's private now
  // (`DashboardNote`) and dropped on read (`normalizeWidget`).
  pages: z.unknown().optional(),
  elements: z
    .array(
      z
        .object({
          id: z.string().min(1).max(40),
          kind: z.enum(ELEMENT_KINDS),
          value: z.number().min(0).max(1_000_000).optional(),
          date: z
            .string()
            .regex(/^\d{4}-\d{2}-\d{2}$/)
            .optional(),
          filter: issueFilterSchema.optional(),
          label: z.string().trim().max(40).optional(),
          style: z.enum(ELEMENT_STYLES).optional(),
          flag: z.boolean().optional(),
          sort: z.enum(ELEMENT_SORTS).optional(),
          color: z.enum(ACCENTS).optional(),
          minSize: z.enum(ELEMENT_MIN_SIZES).optional(),
        })
        .strict(),
    )
    .max(20)
    .optional(),
});

const blockSchema = z
  .object({
    id: z.string().min(1).max(40),
    type: z.enum(BLOCK_TYPES),
    config: baseConfigShape
      .pick({
        filter: true,
        metric: true,
        groupBy: true,
        groupBy2: true,
        chart: true,
        measure: true,
        timeBy: true,
        splitBy: true,
        seriesChart: true,
        openOnly: true,
        sort: true,
        labels: true,
        elements: true,
      })
      .strict(),
  })
  .strict();

const configSchema = baseConfigShape
  .extend({
    blocks: z
      .array(blockSchema)
      .max(6)
      .refine((list) => new Set(list.map((b) => b.id)).size === list.length, {
        message: "Duplicate block id",
      })
      .optional(),
  })
  .strict();

export const notePagesSchema = z
  .array(
    z
      .object({
        id: z.string().min(1).max(40),
        doc: z.record(z.string(), z.unknown()).optional(),
        text: z.string().max(5000).optional(),
      })
      .strict(),
  )
  .min(1)
  .max(12)
  // A note, not a document store.
  .refine((pages) => JSON.stringify(pages).length <= 100_000, {
    message: "Note too large",
  });

const widgetSchema = z
  .object({
    id: z.string().min(1).max(40),
    type: z.enum(WIDGET_TYPES),
    size: z.enum(WIDGET_SIZES),
    config: configSchema,
  })
  .strict();

/** A dashboard's widgets — at most 40, ids unique. */
export const widgetsSchema = z
  .array(widgetSchema)
  .max(40)
  .refine((list) => new Set(list.map((x) => x.id)).size === list.length, {
    message: "Duplicate widget id",
  });

/**
 * Bring a size the kind doesn't offer to the nearest one it does — a
 * stored row may predate a change to the registry.
 */
export function fitSize(type: WidgetType, size: WidgetSize): WidgetSize {
  const sizes = WIDGETS[type].sizes;
  if (sizes.includes(size)) return size;
  const rank = WIDGET_SIZES.indexOf(size);
  return (
    [...sizes].sort(
      (a, b) =>
        Math.abs(WIDGET_SIZES.indexOf(a) - rank) -
        Math.abs(WIDGET_SIZES.indexOf(b) - rank),
    )[0] ?? WIDGETS[type].size
  );
}

/**
 * Read stored widgets. Anything that doesn't validate is `null` (the caller
 * falls back to the next level); sizes and `fill` are brought in line with
 * the registry.
 */
export function parseWidgets(input: unknown): Widget[] | null {
  const parsed = widgetsSchema.safeParse(input);
  if (!parsed.success) return null;
  return parsed.data.map((widget) => normalizeWidget(widget as Widget));
}

export function normalizeWidget(widget: Widget): Widget {
  const def = WIDGETS[widget.type];
  const config = { ...widget.config };
  if (config.background === "fill" && !def.fill) config.background = "tint";
  // A note's text never travels with a layout — it's private to each person.
  if (widget.type === "note") {
    delete config.text;
    delete (config as { pages?: unknown }).pages;
  }
  return { ...widget, size: fitSize(widget.type, widget.size), config };
}
