"use server";

import { z } from "zod";
import {
  ISSUE_KPI_METRICS,
  ISSUE_LIST_SOURCES,
  type IssueKpiMetric,
  type IssueListSource,
} from "@/features/issues/issue-widgets";
import { db } from "@/lib/db";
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
}

const LIST_SIZE = 6;

/**
 * Open issues of the same project for a list widget: those sharing a label,
 * of the same assignee or reporter, or simply the latest ones.
 */
export async function loadIssueWidgetList(
  issueId: string,
  source: IssueListSource,
): Promise<{ rows: IssueListRow[]; total: number } | null> {
  const issue = await visibleIssue(issueId);
  const by = z.enum(ISSUE_LIST_SOURCES).safeParse(source);
  if (!issue || !by.success) return null;
  const match = {
    labels: issue.labels.length
      ? { labels: { hasSome: issue.labels } }
      : undefined,
    assignee: issue.assigneeId ? { assigneeId: issue.assigneeId } : undefined,
    reporter: { reporterId: issue.reporterId },
    project: {},
  }[by.data];
  // Without a label or an assignee there is nothing alike.
  if (!match) return { rows: [], total: 0 };
  const where = {
    ...match,
    projectId: issue.projectId,
    closedAt: null,
    id: { not: issue.id },
  };
  const [rows, total] = await Promise.all([
    db.issue.findMany({
      where,
      select: {
        id: true,
        key: true,
        title: true,
        status: true,
        assigneeId: true,
      },
      orderBy: { updated: "desc" },
      take: LIST_SIZE,
    }),
    db.issue.count({ where }),
  ]);
  return {
    rows: rows.map(({ assigneeId, ...row }) => ({
      ...row,
      assignee: assigneeId,
    })),
    total,
  };
}

const DAY = 86_400_000;

/** One number about the issue's project, for a number widget. */
export async function loadIssueWidgetNumber(
  issueId: string,
  metric: IssueKpiMetric,
): Promise<number | null> {
  const issue = await visibleIssue(issueId);
  const kind = z.enum(ISSUE_KPI_METRICS).safeParse(metric);
  if (!issue || !kind.success) return null;
  const now = Date.now();
  const open = { closedAt: null };
  const where = {
    open: () => open,
    started: async () => {
      const statuses = await db.status.findMany({
        where: { category: "started" },
        select: { id: true },
      });
      return { ...open, status: { in: statuses.map(({ id }) => id) } };
    },
    // Due dates carry only their day: overdue from the day after.
    overdue: () => ({
      ...open,
      dueDate: { lt: new Date(now - (now % DAY)) },
    }),
    unassigned: () => ({ ...open, assigneeId: null }),
    closedWeek: () => ({ closedAt: { gte: new Date(now - 7 * DAY) } }),
  }[kind.data];
  return db.issue.count({
    where: { ...(await where()), projectId: issue.projectId },
  });
}
