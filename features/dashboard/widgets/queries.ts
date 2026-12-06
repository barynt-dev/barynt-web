import "server-only";
import { cache } from "react";
import {
  type DashboardScope,
  toDashboardScope,
} from "@/features/dashboard/scope";
import type {
  DashboardTarget,
  DashboardView,
  WidgetData,
  WidgetDataMap,
} from "@/features/dashboard/widgets/types";
import {
  type CustomWidgetEntry,
  defaultWidgets,
  layoutKey,
  parseWidgets,
  toBlocks,
  type Widget,
} from "@/features/dashboard/widgets/widgets";
import { getVisibleViewById } from "@/features/views/queries";
import { type RangeKey, toRange, windowFor } from "@/lib/buckets";
import { db } from "@/lib/db";
import {
  currentUserCanEnterWorkspace,
  currentUserId,
  hasPermission,
  visibleProjectIds,
} from "@/lib/permissions";
import { buildCtx, type Resolved } from "./tiles/data/context";
import { widgetData } from "./tiles/data/load";

// ─── Dashboards (BARY-169) ──────────────────────────────────────────────────
//
// Every widget is computed on its own: the dashboard's scope (projects,
// "mine", a view's filter) AND the widget's own filter. Counting happens in
// the database; the time series fetch a single date column of the matching
// issues and bucket them here — a `GROUP BY` only knows buckets with
// something in them, and a quiet week has to be a zero, not a gap.
//
// **Permissions.** Everything hangs off seeing the issues: `project.view`
// for a project, entering the workspace (and then only its visible
// projects) for the workspace, seeing the view for a view. `null` means
// "doesn't exist for you"; the page turns it into a 404.
const resolveTarget = cache(
  async (
    kind: DashboardTarget["kind"],
    id: string,
  ): Promise<Resolved | null> => {
    const userId = await currentUserId();
    if (!userId) return null;

    if (kind === "project") {
      if (!(await hasPermission("project.view", { projectId: id })))
        return null;
      const project = await db.project.findUnique({
        where: { id },
        select: { workspaceId: true },
      });
      if (!project) return null;
      const [canViewAll, canEditShared] = await Promise.all([
        hasPermission("dashboard.view.all", { projectId: id }),
        hasPermission("dashboard.manage", { projectId: id }),
      ]);
      return {
        workspaceId: project.workspaceId,
        projectId: id,
        projectIds: [id],
        viewFilter: null,
        canViewAll,
        canEdit: true,
        canEditShared,
        viewWidgets: null,
      };
    }

    if (kind === "workspace") {
      if (!(await currentUserCanEnterWorkspace(id))) return null;
      const [visible, canViewAll, canEditShared] = await Promise.all([
        visibleProjectIds(id),
        hasPermission("dashboard.view.all", { workspaceId: id }),
        hasPermission("dashboard.manage", { workspaceId: id }),
      ]);
      return {
        workspaceId: id,
        projectId: null,
        projectIds: [...visible],
        viewFilter: null,
        canViewAll,
        canEdit: true,
        canEditShared,
        viewWidgets: null,
      };
    }

    const view = await getVisibleViewById(id);
    if (!view) return null;
    const visible = await visibleProjectIds(view.workspaceId);
    const projectIds = view.projectId
      ? visible.has(view.projectId)
        ? [view.projectId]
        : []
      : [...visible];
    const canViewAll = await hasPermission(
      "dashboard.view.all",
      view.projectId
        ? { projectId: view.projectId }
        : { workspaceId: view.workspaceId },
    );
    return {
      workspaceId: view.workspaceId,
      projectId: view.projectId,
      projectIds,
      viewFilter: view.filter,
      canViewAll,
      canEdit: view.canEdit,
      canEditShared: false,
      viewWidgets: view.display.widgets,
    };
  },
);

// ── Layout ───────────────────────────────────────────────────────────────────

/**
 * The widgets a person sees: their own row, else the default admins set,
 * else the built-in one. A row that no longer validates counts as missing.
 */
async function layoutFor(
  target: DashboardTarget,
  resolved: Resolved,
  userId: string,
  scope: DashboardScope,
): Promise<{ widgets: Widget[]; personal: boolean; hasShared: boolean }> {
  if (target.kind === "view") {
    return {
      widgets: parseWidgets(resolved.viewWidgets) ?? defaultWidgets("view"),
      personal: false,
      hasShared: false,
    };
  }
  const sharedKey = layoutKey(target, null);
  const personalKey = layoutKey(target, userId);
  const rows = await db.dashboardLayout.findMany({
    where: { key: { in: [sharedKey, personalKey] } },
    select: { key: true, widgets: true },
  });
  const shared = parseWidgets(rows.find((r) => r.key === sharedKey)?.widgets);
  const personal = parseWidgets(
    rows.find((r) => r.key === personalKey)?.widgets,
  );
  return {
    // Someone looking at their own issues ("mine") starts from the personal
    // default; the shared one is the team's view of everything.
    widgets:
      personal ??
      (scope === "mine"
        ? defaultWidgets(target.kind, "mine")
        : (shared ?? defaultWidgets(target.kind, "all"))),
    personal: !!personal,
    hasShared: !!shared,
  };
}

/** Range and scope this person last opened the dashboard with. */
async function storedPrefs(
  target: DashboardTarget,
  userId: string,
): Promise<{ range: string | null; scope: string | null }> {
  if (target.kind === "project") {
    const row = await db.dashboardPreference.findUnique({
      where: { userId_projectId: { userId, projectId: target.id } },
      select: { range: true, scope: true },
    });
    return { range: row?.range ?? null, scope: row?.scope ?? null };
  }
  if (target.kind === "workspace") {
    const row = await db.workspaceDashboardPreference.findUnique({
      where: { userId_workspaceId: { userId, workspaceId: target.id } },
      select: { range: true, scope: true },
    });
    return { range: row?.range ?? null, scope: row?.scope ?? null };
  }
  return { range: null, scope: null };
}

/** Data for the given widgets — the page's load and the edit mode's
 *  refresh after a widget was added or reconfigured. */
export async function computeWidgets(
  target: DashboardTarget,
  widgets: Widget[],
  range: RangeKey,
  scope: DashboardScope,
): Promise<WidgetDataMap | null> {
  const userId = await currentUserId();
  if (!userId) return null;
  const resolved = await resolveTarget(target.kind, target.id);
  if (!resolved) return null;
  const effective: DashboardScope = resolved.canViewAll ? scope : "mine";
  const ctx = await buildCtx(target, resolved, userId, range, effective);

  const entries = await Promise.all(
    widgets.map(async (widget) => {
      try {
        return [widget.id, await widgetData(ctx, widget)] as const;
      } catch (error) {
        // One broken widget (a filter pointing at something gone) must not
        // take the whole dashboard down — it shows as empty.
        console.error("dashboard widget failed", widget.type, error);
        return [widget.id, null] as const;
      }
    }),
  );
  return Object.fromEntries(
    entries.filter(
      (entry): entry is readonly [string, WidgetData] => !!entry[1],
    ),
  );
}

/**
 * A whole dashboard. Range and scope follow the usual precedence: the
 * address, then what the person last chose, then the default.
 */
export async function getDashboard(
  target: DashboardTarget,
  params: { range?: string; scope?: string } = {},
): Promise<DashboardView | null> {
  const userId = await currentUserId();
  if (!userId) return null;
  const resolved = await resolveTarget(target.kind, target.id);
  if (!resolved) return null;

  const stored = await storedPrefs(target, userId);
  const range = toRange(params.range ?? stored.range ?? undefined);
  const wanted = toDashboardScope(params.scope, stored.scope);
  const scope: DashboardScope = resolved.canViewAll ? wanted : "mine";
  const layout = await layoutFor(target, resolved, userId, scope);

  const [data, customWidgets] = await Promise.all([
    computeWidgets(target, layout.widgets, range, scope).then((d) => d ?? {}),
    customWidgetsFor(resolved.workspaceId, userId),
  ]);

  return {
    target,
    range,
    unit: windowFor(range).unit,
    scope,
    canViewAll: resolved.canViewAll,
    layout: {
      ...layout,
      canEdit: resolved.canEdit,
      canEditShared: resolved.canEditShared,
    },
    data,
    customWidgets,
  };
}

/** The viewer's own custom widgets and the ones others share in the
 *  workspace — the gallery's last section. */
async function customWidgetsFor(
  workspaceId: string,
  userId: string,
): Promise<CustomWidgetEntry[]> {
  const rows = await db.customWidget.findMany({
    where: { workspaceId, OR: [{ userId }, { shared: true }] },
    select: { id: true, name: true, widget: true, shared: true, userId: true },
    orderBy: [{ name: "asc" }],
  });
  return rows.flatMap((row) => {
    // Stored without an id (every placement gets its own) — the entry's
    // own id stands in while it's in the gallery.
    // Older ones were a single kind — they read as one block now.
    const parsed = parseWidgets([
      { ...(row.widget as Record<string, unknown>), id: row.id },
    ])?.[0];
    const widget = parsed && toBlocks(parsed);
    return widget
      ? [
          {
            id: row.id,
            name: row.name,
            widget,
            shared: row.shared,
            mine: row.userId === userId,
          },
        ]
      : [];
  });
}

/** For the server actions: may the current user see, edit (own or view), or
 *  set the shared default of this dashboard? */
export async function dashboardAccess(target: DashboardTarget) {
  const resolved = await resolveTarget(target.kind, target.id);
  return resolved
    ? {
        workspaceId: resolved.workspaceId,
        projectId: resolved.projectId,
        canEdit: resolved.canEdit,
        canEditShared: resolved.canEditShared,
      }
    : null;
}
