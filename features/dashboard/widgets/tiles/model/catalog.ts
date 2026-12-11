import type { PartColor, WidgetAccent } from "@/features/widgets/appearance";
import type { Widget, WidgetConfig, WidgetSize } from "./config";

export interface WidgetDef {
  icon: string;
  /** The sizes this kind offers, small to large. */
  sizes: WidgetSize[];
  size: WidgetSize;
  accent: WidgetAccent;
  /** Has chart labels (legend, axes, values) to switch. */
  chart?: boolean;
  /** May take the `fill` background — only kinds without data colors. */
  fill?: boolean;
  /** Reads issues (and so takes a filter). */
  issues: boolean;
  /** The gallery's section. */
  group: "numbers" | "charts" | "lists" | "team" | "other";
  /** Only on these dashboards — a project has no projects or links. */
  kinds?: ("project" | "workspace" | "view")[];
  /** Not listed in the gallery (made by the builder). */
  hidden?: boolean;
  config: WidgetConfig;
}

const dashboardWidgets = {
  kpi: {
    icon: "lucide:hash",
    // One number — beyond L there's only more empty space.
    sizes: ["S", "M", "L"],
    size: "S",
    accent: "blue",
    fill: true,
    issues: true,
    group: "numbers",
    config: { metric: "open" },
  },
  progress: {
    icon: "lucide:target",
    sizes: ["S", "M", "L", "T", "XL"],
    size: "M",
    accent: "lime",
    fill: true,
    issues: true,
    group: "numbers",
    config: {},
  },
  distribution: {
    icon: "lucide:chart-pie",
    sizes: ["S", "M", "L", "T", "XL"],
    size: "L",
    accent: "indigo",
    chart: true,
    issues: true,
    group: "charts",
    config: { groupBy: "status", chart: "ring" },
  },
  attention: {
    icon: "lucide:triangle-alert",
    sizes: ["S", "M", "L", "T"],
    size: "L",
    accent: "red",
    issues: true,
    group: "lists",
    config: {},
  },
  issues: {
    icon: "lucide:list",
    sizes: ["S", "M", "L", "T", "XL"],
    size: "L",
    accent: "blue",
    issues: true,
    group: "lists",
    config: { sort: "updated", openOnly: true },
  },
  flow: {
    icon: "lucide:chart-column",
    sizes: ["S", "M", "L", "T", "XL"],
    size: "XL",
    accent: "blue",
    chart: true,
    issues: true,
    group: "charts",
    config: {},
  },
  burnup: {
    icon: "lucide:chart-area",
    sizes: ["M", "L", "XL"],
    size: "XL",
    accent: "lime",
    chart: true,
    issues: true,
    group: "charts",
    config: {},
  },
  cycle: {
    icon: "lucide:timer",
    sizes: ["S", "M", "L", "XL"],
    size: "L",
    accent: "teal",
    chart: true,
    issues: true,
    group: "charts",
    config: {},
  },
  workload: {
    icon: "lucide:users",
    sizes: ["M", "L", "T"],
    size: "L",
    accent: "purple",
    chart: true,
    issues: true,
    group: "lists",
    config: {},
  },
  matrix: {
    icon: "lucide:grid-3x3",
    sizes: ["S", "M", "L", "T", "XL"],
    size: "L",
    accent: "indigo",
    issues: true,
    group: "charts",
    config: { groupBy: "assignee", groupBy2: "status", openOnly: true },
  },
  age: {
    icon: "lucide:hourglass",
    sizes: ["M", "L"],
    size: "M",
    accent: "orange",
    chart: true,
    issues: true,
    group: "charts",
    config: {},
  },
  about: {
    icon: "lucide:info",
    sizes: ["M", "L", "XL"],
    size: "L",
    accent: "green",
    issues: false,
    group: "other",
    config: { background: "gradient" },
  },
  members: {
    icon: "lucide:users",
    sizes: ["M", "L", "T"],
    size: "L",
    accent: "purple",
    issues: false,
    group: "team",
    config: {},
  },
  teams: {
    icon: "lucide:users-round",
    sizes: ["S", "M", "L", "T"],
    size: "L",
    accent: "teal",
    issues: false,
    group: "team",
    config: {},
  },
  labels: {
    icon: "lucide:tag",
    sizes: ["M", "L", "T"],
    size: "L",
    accent: "pink",
    issues: false,
    group: "team",
    config: {},
  },
  projects: {
    icon: "lucide:folders",
    sizes: ["M", "L", "T", "XL"],
    size: "L",
    accent: "blue",
    issues: false,
    group: "team",
    kinds: ["workspace", "view"],
    config: {},
  },
  links: {
    icon: "lucide:link",
    sizes: ["S", "M", "L"],
    size: "M",
    accent: "indigo",
    issues: false,
    group: "other",
    kinds: ["workspace", "view"],
    config: {},
  },
  shortcuts: {
    icon: "lucide:layout-grid",
    sizes: ["M", "L", "W"],
    size: "L",
    accent: "gray",
    issues: false,
    group: "other",
    config: { background: "tint" },
  },
  activity: {
    icon: "lucide:history",
    sizes: ["M", "L", "T"],
    size: "L",
    accent: "ochre",
    issues: false,
    group: "lists",
    config: {},
  },
  note: {
    icon: "lucide:sticky-note",
    sizes: ["S", "M", "L", "T"],
    size: "M",
    accent: "ochre",
    fill: true,
    issues: false,
    group: "other",
    config: { background: "fill" },
  },
  cfd: {
    icon: "lucide:layers",
    sizes: ["M", "L", "T", "XL"],
    size: "XL",
    accent: "teal",
    chart: true,
    issues: true,
    group: "charts",
    config: {},
  },
  timeInStatus: {
    icon: "lucide:clock-3",
    sizes: ["M", "L", "T"],
    size: "L",
    accent: "amber",
    chart: true,
    issues: true,
    group: "charts",
    config: {},
  },
  embed: {
    icon: "lucide:app-window",
    sizes: ["S", "M", "L", "XL", "W"],
    size: "L",
    accent: "gray",
    issues: false,
    group: "other",
    config: { embedKind: "website" },
  },
  blocks: {
    icon: "lucide:blocks",
    sizes: ["S", "M", "L", "T", "XL"],
    size: "L",
    accent: "blue",
    issues: true,
    group: "other",
    hidden: true,
    config: {},
  },
} satisfies Record<string, WidgetDef>;

export type WidgetType = keyof typeof dashboardWidgets;

export const WIDGETS: Record<WidgetType, WidgetDef> = dashboardWidgets;

export const WIDGET_TYPES = Object.keys(WIDGETS) as WidgetType[];

/** A fresh widget of a kind, with its defaults. */
export function newWidget(type: WidgetType, id: string): Widget {
  const def = WIDGETS[type];
  return { id, type, size: def.size, config: { ...def.config } };
}

/** Whether a kind belongs on this dashboard. */
export function offeredOn(
  type: WidgetType,
  kind: "project" | "workspace" | "view",
): boolean {
  const kinds = WIDGETS[type].kinds;
  if (WIDGETS[type].hidden) return false;
  return (
    (!kinds || kinds.includes(kind)) && !(kind === "view" && type === "about")
  );
}

/** The accent a widget is drawn in — its own or its kind's. */
export function accentOf(widget: Widget): PartColor {
  return widget.config.accent ?? WIDGETS[widget.type].accent;
}
