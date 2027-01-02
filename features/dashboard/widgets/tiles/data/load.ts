import "server-only";
import {
  getProjectActivity,
  getWorkspaceActivity,
} from "@/features/audit/queries";
import type { WidgetData } from "@/features/dashboard/widgets/types";
import {
  blockWidget,
  elementOf,
  notePagesSchema,
  type Widget,
} from "@/features/dashboard/widgets/widgets";
import { appBaseUrl } from "@/lib/app-url";
import { db } from "@/lib/db";
import { framePolicy } from "@/lib/net/embed-check";
import { aboutFor } from "./about";
import { age, matrix, workload } from "./comparisons";
import { type Ctx, DAY, filterWhere, type Where } from "./context";
import { distribution } from "./distribution";
import { attention, issues } from "./issue-lists";
import { boardHref, measureOf, secondNumber } from "./issue-metrics";
import { kpi, progress } from "./numbers";
import { shortcuts } from "./shortcuts";
import { burnup, cfd, cycle, flow, timeInStatus } from "./trends";
import { labels, links, members, projects, teams } from "./workspace";

export async function widgetData(
  ctx: Ctx,
  widget: Widget,
): Promise<WidgetData> {
  const { config } = widget;
  const own = await filterWhere(config.filter);
  const where: Where = { AND: [ctx.base, own] };
  const { resolved } = ctx;

  switch (widget.type) {
    case "blocks": {
      // Every block as a widget of its kind — the widget's filter and the
      // block's own together (`blockWidget`).
      const entries = await Promise.all(
        (config.blocks ?? []).map(
          async (block) =>
            [
              block.id,
              await widgetData(ctx, blockWidget(widget, block)),
            ] as const,
        ),
      );
      return { type: "blocks", blocks: Object.fromEntries(entries) };
    }
    case "kpi":
      return kpi(
        ctx,
        where,
        config.metric ?? "open",
        config.filter,
        config.measure ?? "count",
        widget,
      );
    case "progress": {
      const measure = config.measure ?? "count";
      const canceled = ctx.closed.filter((id) => !ctx.completed.includes(id));
      const notCanceled: Where = {
        AND: [where, { status: { notIn: canceled } }],
      };
      const extra: [string, string][] = [["statusCategory.not", "canceled"]];
      const base = await progress(ctx, where, measure);
      // Forecast: the pace of the last N weeks (its own setting) or of the
      // range, applied to what's left.
      const forecast = elementOf(widget, "forecast");
      const paceTo = forecast?.value ? new Date() : ctx.window.to;
      const paceFrom = forecast?.value
        ? new Date(paceTo.getTime() - forecast.value * 7 * DAY)
        : ctx.window.from;
      const [href, second, recent] = await Promise.all([
        boardHref(ctx, config.filter, extra),
        secondNumber(ctx, notCanceled, widget, extra, measure),
        forecast
          ? measureOf(
              {
                AND: [
                  where,
                  { status: { in: ctx.completed } },
                  { closedAt: { gte: paceFrom, lt: paceTo } },
                ],
              },
              measure,
            )
          : Promise.resolve(0),
      ]);
      const days = Math.max(1, (paceTo.getTime() - paceFrom.getTime()) / DAY);
      const left =
        base.type === "progress" ? Math.max(0, base.total - base.done) : 0;
      return {
        ...(base as Extract<WidgetData, { type: "progress" }>),
        href,
        second,
        forecastDays:
          forecast && recent > 0 ? Math.ceil(left / (recent / days)) : null,
      };
    }
    case "distribution":
      return distribution(
        ctx,
        where,
        config.groupBy ?? "status",
        config.openOnly ?? false,
        config.filter,
        config.measure ?? "count",
      );
    case "attention":
      return attention(ctx, where, config.sort, config.filter, config.audience);
    case "issues":
      return issues(ctx, where, config.sort, config.openOnly ?? true, widget);
    case "flow":
      return flow(ctx, where, config.filter, config);
    case "burnup":
      return burnup(ctx, where);
    case "cycle":
      return cycle(ctx, where, config.cycleBy ?? "lead");
    case "cfd":
      return cfd(ctx, where, config.flowBy ?? "category", !!config.hideDone);
    case "timeInStatus":
      return timeInStatus(ctx, where, config.flowBy ?? "category");
    case "workload":
      return workload(ctx, where, config.filter);
    case "matrix":
      return matrix(
        ctx,
        where,
        config.groupBy ?? "assignee",
        config.groupBy2 ?? "status",
        config.openOnly ?? true,
        config.measure ?? "count",
      );
    case "age":
      return age(ctx, where, config.sort);
    case "about":
      return {
        type: "about",
        about: await aboutFor(resolved.workspaceId, resolved.projectId),
      };
    case "activity": {
      const view = resolved.projectId
        ? await getProjectActivity(resolved.projectId, 20)
        : await getWorkspaceActivity(resolved.workspaceId, 20);
      return { type: "activity", entries: view.entries };
    }
    case "members":
      return members(ctx);
    case "teams":
      return teams(ctx);
    case "labels":
      return labels(ctx);
    case "projects":
      return projects(ctx);
    case "links":
      return links(resolved.workspaceId);
    case "embed":
      return {
        type: "embed",
        framing:
          config.embedKind !== "image" && config.url
            ? await framePolicy(config.url, appBaseUrl())
            : null,
      };
    case "shortcuts":
      return shortcuts(resolved.workspaceId, resolved.projectId);
    case "note": {
      // Only this person's own text — never anyone else's.
      const row = await db.dashboardNote.findUnique({
        where: { key: `${ctx.targetKey}:${widget.id}:${ctx.userId}` },
        select: { pages: true },
      });
      const pages = notePagesSchema.safeParse(row?.pages);
      return {
        type: "note",
        pages: pages.success ? pages.data : [{ id: "p1" }],
      };
    }
  }
}
