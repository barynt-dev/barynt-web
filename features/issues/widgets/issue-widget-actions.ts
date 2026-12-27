"use server";

import { getTimeZone } from "next-intl/server";
import { z } from "zod";
import { todayAsDueDate } from "@/features/issues/fields/due-date";
import {
  ISSUE_KPI_METRICS,
  ISSUE_LIST_SOURCES,
  type IssueKpiMetric,
  type IssueListMatch,
  type IssueListSource,
} from "@/features/issues/widgets/model/issue-widgets";
import { db } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";
import { can } from "@/lib/permissions";
import { getSession } from "@/lib/session";

/** The open issue, if the person asking may see its project. */
async function visibleIssue(issueId: string) {
  const session = await getSession();
  if (!session) return null;
  const issue = await db.issue.findUnique({
    where: { id: z.string().parse(issueId) },
    select: {
      id: true,
      projectId: true,
      labels: true,
      assigneeId: true,
      reporterId: true,
      type: true,
      priority: true,
      status: true,
      project: { select: { workspaceId: true } },
    },
  });
  if (
    !issue ||
    !(await can(session.userId, "project.view", { projectId: issue.projectId }))
  )
    return null;
  return issue;
}

export interface IssueListRow {
  id: string;
  key: number;
  title: string;
  status: string;
  assignee: string | null;
  /** The labels it shares with the open issue. */
  shared?: string[];
}

const LIST_SIZE = 6;
/** How many alike issues are looked at to put the most alike first. */
const LIST_POOL = 60;

const listOptions = z.object({
  sources: z.array(z.enum(ISSUE_LIST_SOURCES)).min(1).max(8),
  size: z.union([z.literal(3), z.literal(6), z.literal(10)]).catch(LIST_SIZE),
  withClosed: z.boolean().catch(false),
});

/**
 * Issues of the same project for a list widget: those that share all of
 * the chosen with the open one — a label, the assignee, the reporter, the
 * type, the priority, the status — or simply the latest ones. Open ones
 * unless done ones are asked for too; those sharing the most labels first,
 * then the latest. `missing`: what the open issue lacks to compare by.
 */
export async function loadIssueWidgetList(
  issueId: string,
  options: {
    sources: IssueListSource[];
    size?: number;
    withClosed?: boolean;
  },
): Promise<{
  rows: IssueListRow[];
  total: number;
  missing?: IssueListMatch;
} | null> {
  const issue = await visibleIssue(issueId);
  const parsed = listOptions.safeParse(options);
  if (!issue || !parsed.success) return null;
  const { sources, size, withClosed } = parsed.data;
  const project = sources.includes("project");
  const match: Record<IssueListMatch, object | undefined> = {
    labels: issue.labels.length
      ? { labels: { hasSome: issue.labels } }
      : undefined,
    assignee: issue.assigneeId ? { assigneeId: issue.assigneeId } : undefined,
    reporter: { reporterId: issue.reporterId },
    type: { type: issue.type },
    priority: { priority: issue.priority },
    status: { status: issue.status },
  };
  const matches = project
    ? []
    : sources.filter(
        (source): source is IssueListMatch => source !== "project",
      );
  // Without a label or an assignee there is nothing alike.
  const missing = matches.find((source) => !match[source]);
  if (missing) return { rows: [], total: 0, missing };
  const where = {
    AND: matches.map((source) => match[source] ?? {}),
    projectId: issue.projectId,
    archivedAt: null,
    ...(withClosed ? {} : { closedAt: null }),
    id: { not: issue.id },
  };
  const [pool, total] = await Promise.all([
    db.issue.findMany({
      where,
      select: {
        id: true,
        key: true,
        title: true,
        status: true,
        assigneeId: true,
        labels: true,
      },
      orderBy: { updated: "desc" },
      take: matches.includes("labels") ? LIST_POOL : size,
    }),
    db.issue.count({ where }),
  ]);
  const rows = pool.map(({ assigneeId, labels, ...row }) => ({
    ...row,
    assignee: assigneeId,
    shared: labels.filter((label) => issue.labels.includes(label)),
  }));
  // The most alike first; the sort keeps the latest first among equals.
  if (matches.includes("labels"))
    rows.sort((a, b) => b.shared.length - a.shared.length);
  return { rows: rows.slice(0, size), total };
}

const DAY = 86_400_000;

/** Which issues a number widget counts, besides being in the project. */
async function metricWhere(
  metric: IssueKpiMetric,
  workspaceId: string,
): Promise<Prisma.IssueWhereInput> {
  const now = Date.now();
  const open = { closedAt: null };
  switch (metric) {
    case "open":
      return open;
    case "started": {
      // Statuses are shared rows linked to workspaces: only this one's.
      const statuses = await db.status.findMany({
        where: {
          category: "started",
          workspaces: { some: { workspaceId } },
        },
        select: { id: true },
      });
      return { ...open, status: { in: statuses.map(({ id }) => id) } };
    }
    case "overdue":
      // Due dates carry only their day: overdue from the day after — the
      // account's day, as the badge counts it (BARY-322).
      return {
        ...open,
        dueDate: {
          lt: new Date(todayAsDueDate(new Date(now), await getTimeZone())),
        },
      };
    case "unassigned":
      return { ...open, assigneeId: null };
    case "closedWeek":
      return { closedAt: { gte: new Date(now - 7 * DAY) } };
  }
}

/** One number about the issue's project, for a number widget. */
export async function loadIssueWidgetNumber(
  issueId: string,
  metric: IssueKpiMetric,
): Promise<number | null> {
  const issue = await visibleIssue(issueId);
  const kind = z.enum(ISSUE_KPI_METRICS).safeParse(metric);
  if (!issue || !kind.success) return null;
  return db.issue.count({
    where: {
      ...(await metricWhere(kind.data, issue.project.workspaceId)),
      projectId: issue.projectId,
      archivedAt: null,
    },
  });
}
