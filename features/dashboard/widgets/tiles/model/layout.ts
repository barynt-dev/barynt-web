import { WIDGETS, type WidgetType } from "./catalog";
import type { Widget, WidgetConfig, WidgetSize } from "./config";

// ─── Defaults ────────────────────────────────────────────────────────────────

/** Fixed ids so the default layout is stable across renders and requests. */
function w(
  id: string,
  type: WidgetType,
  size: WidgetSize,
  config: WidgetConfig = {},
): Widget {
  return { id, type, size, config: { ...WIDGETS[type].config, ...config } };
}

/**
 * What a project or workspace dashboard shows before anyone changes it.
 * Coarse to fine: the state in numbers and its movement, then how it's
 * distributed and what needs attention, then how it developed.
 */
export function defaultWidgets(
  kind: "project" | "workspace" | "view",
  scope: "all" | "mine" = "all",
): Widget[] {
  // Each packs into 8 columns without a gap; narrower grids reflow the same
  // order. Chosen from the mockups (BARY-169): workspace C "calm",
  // workspace-for-me B "focus", project A "status", project-for-me C
  // "compact".
  if (kind === "view") {
    return [
      w("flow", "flow", "XL"),
      w("open", "kpi", "S", { metric: "open", background: "fill" }),
      w("inProgress", "kpi", "S", {
        metric: "inProgress",
        accent: "amber",
        background: "tint",
      }),
      w("overdue", "kpi", "S", {
        metric: "overdue",
        accent: "red",
        background: "tint",
      }),
      w("closed", "kpi", "S", { metric: "closed", accent: "green" }),
      w("cycle", "cycle", "M", { background: "gradient" }),
      w("done", "progress", "M", { background: "fill" }),
      w("status", "distribution", "L", { groupBy: "status" }),
      w("attention", "attention", "L"),
      w("workload", "workload", "L"),
      w("priority", "distribution", "L", {
        groupBy: "priority",
        chart: "bars",
        openOnly: true,
        accent: "orange",
      }),
    ];
  }

  // The four numbers most dashboards open with — in "mine" they count the
  // person's own issues (the scope filters).
  const numbers = (mine: boolean) => [
    w("open", "kpi", "S", { metric: "open", background: "fill" }),
    mine
      ? w("overdue", "kpi", "S", {
          metric: "overdue",
          accent: "red",
          background: "tint",
        })
      : w("inProgress", "kpi", "S", {
          metric: "inProgress",
          accent: "amber",
          background: "tint",
        }),
    mine
      ? w("inProgress", "kpi", "S", {
          metric: "inProgress",
          accent: "amber",
          background: "tint",
        })
      : w("overdue", "kpi", "S", {
          metric: "overdue",
          accent: "red",
          background: "tint",
        }),
    w("closed", "kpi", "S", { metric: "closed", accent: "green" }),
  ];

  if (kind === "workspace" && scope === "all") {
    // C "calm": a welcome, the numbers, the movement, what needs a look,
    // the projects, and the way on.
    return [
      w("about", "about", "M", { background: "gradient" }),
      ...numbers(false),
      w("done", "progress", "M", { background: "fill" }),
      w("flow", "flow", "XL"),
      w("attention", "attention", "L"),
      w("projectList", "projects", "L"),
      w("shortcuts", "shortcuts", "W", { background: "tint" }),
    ];
  }

  if (kind === "workspace") {
    // B "focus": what's due next and what moved last, two numbers, one's
    // own pace, a note, and the way to inbox and views.
    return [
      w("next", "issues", "L", { sort: "dueDate", accent: "amber" }),
      w("recent", "issues", "L", { sort: "updated" }),
      w("open", "kpi", "S", { metric: "open", background: "fill" }),
      w("overdue", "kpi", "S", {
        metric: "overdue",
        accent: "red",
        background: "tint",
      }),
      w("flow", "flow", "M"),
      w("note", "note", "M"),
      w("shortcuts", "shortcuts", "M", {
        background: "tint",
        shortcuts: ["inbox", "myIssues", "views"],
      }),
    ];
  }

  if (scope === "all") {
    // A "status": what the project is, its numbers and movement, then
    // where it stands and where it snags.
    return [
      w("about", "about", "L", { background: "gradient" }),
      ...numbers(false),
      w("flow", "flow", "XL"),
      w("status", "distribution", "L", { groupBy: "status" }),
      w("attention", "attention", "L"),
      w("workload", "workload", "L"),
      w("cycle", "cycle", "M", { background: "gradient" }),
      w("done", "progress", "M", { background: "fill" }),
    ];
  }

  // Project for me, C "compact": my issues here, my numbers, the project
  // in a line, and the way on.
  return [
    w("mine", "issues", "XL", { sort: "dueDate" }),
    ...numbers(true),
    w("about", "about", "M", { background: "gradient" }),
    w("done", "progress", "M", { background: "fill" }),
    w("shortcuts", "shortcuts", "W", { background: "tint" }),
  ];
}

/** Move `id` to where `targetId` sits (drag and drop in edit mode). */
export function moveWidgetTo(
  widgets: Widget[],
  id: string,
  targetId: string,
): Widget[] {
  const from = widgets.findIndex((x) => x.id === id);
  const to = widgets.findIndex((x) => x.id === targetId);
  if (from < 0 || to < 0 || from === to) return widgets;
  const next = [...widgets];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/** Storage key of a dashboard's layout row (`DashboardLayout.key`). */
export function layoutKey(
  target: { kind: "project" | "workspace"; id: string },
  userId: string | null,
): string {
  return `${target.kind}:${target.id}${userId ? `:${userId}` : ""}`;
}
