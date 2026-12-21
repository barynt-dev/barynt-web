import "server-only";
import type { DashboardScope } from "@/features/dashboard/scope";
import type {
  DashboardIssue,
  DashboardTarget,
} from "@/features/dashboard/widgets/types";
import {
  filterContext,
  getIssueTypes,
  getPriorities,
  getStatuses,
} from "@/features/issues/data/queries";
import type { IssueFilter } from "@/features/issues/filters/filter";
import type { SlugLookups } from "@/features/issues/filters/filter-url";
import { toIssueWhere } from "@/features/issues/filters/filter-where";
import {
  previousWindow,
  type RangeKey,
  type Window,
  windowFor,
} from "@/lib/buckets";
import { type FieldOption, toOptions } from "@/lib/custom-fields";
import { db } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";
import { projectPath, workspacePath } from "@/lib/nav";
import { resolveAvatarUrl } from "@/lib/storage";
import type { IssueType, Priority, Status, User } from "@/types";
import { type ProjectRules, projectRules } from "./project-rules";
import { placeOf } from "./workspace";

export type Where = Prisma.IssueWhereInput;

/** The status ladder's colors, by category. */
export const CATEGORY_COLORS: Record<string, string> = {
  backlog: "#8a9099",
  unstarted: "#b8bcc4",
  started: "#e0992b",
  completed: "#5ab98a",
  canceled: "#5f6b71",
};

/** After how long an in-progress issue counts as stale. */
export const STALE_DAYS = 14;

/** Rows a list widget brings at most — the tall size shows about this many. */
export const LIST_LIMIT = 12;

/** Entries per distribution before the rest becomes "other". */
export const SLICE_LIMIT = 12;

export const DAY = 86_400_000;

export const USER_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  handle: true,
  email: true,
  color: true,
  image: true,
  avatarKey: true,
} as const;

type UserRow = Prisma.UserGetPayload<{ select: typeof USER_SELECT }>;

export async function mapUser(user: UserRow): Promise<User> {
  const image = (await resolveAvatarUrl(user.avatarKey)) ?? user.image;
  return {
    id: user.id,
    firstName: user.firstName,
    lastName: user.lastName,
    handle: user.handle,
    email: user.email,
    color: user.color,
    ...(image ? { image } : {}),
  };
}

export const ISSUE_SELECT = {
  id: true,
  key: true,
  title: true,
  status: true,
  priority: true,
  updated: true,
  dueDate: true,
  projectId: true,
  storyPoints: true,
  labels: true,
  assignee: { select: USER_SELECT },
} as const;

export type IssueRow = Prisma.IssueGetPayload<{ select: typeof ISSUE_SELECT }>;

// ── What a dashboard is about ────────────────────────────────────────────────
export interface Resolved {
  workspaceId: string;
  /** The project a project dashboard (or a project's view) belongs to. */
  projectId: string | null;
  projectIds: string[];
  viewFilter: IssueFilter | null;
  canViewAll: boolean;
  canEdit: boolean;
  canEditShared: boolean;
  /** For a view: its stored widgets. */
  viewWidgets: unknown;
}

// ── Shared context for one computation ──────────────────────────────────────

/** A custom field as the widgets read it. */
export interface WidgetCustomField {
  id: string;
  key: string;
  type: string;
  options: FieldOption[];
}

export interface Ctx {
  resolved: Resolved;
  userId: string;
  base: Where;
  window: Window;
  previous: Window;
  closed: string[];
  started: string[];
  /** The workflow rules of each project the dashboard covers, by id: each
   *  project offers its own values, so "In review", "Urgent" and "Needs
   *  attention" are decided per project (BARY-281). */
  rules: Map<string, ProjectRules>;
  completed: string[];
  statuses: Status[];
  priorities: Priority[];
  types: IssueType[];
  prefixes: Map<string, string>;
  statusById: Map<string, Status>;
  /** The workspace's custom fields by id — what a `cf:<id>` grouping or
   *  measure needs (BARY-197). */
  customFields: Map<string, WidgetCustomField>;
  scope: DashboardScope;
  /** "<kind>:<id>" — where a private note is filed. */
  targetKey: string;
  /** The board this dashboard's numbers come from: the project's, or the
   *  workspace's across projects. */
  boardBase: string;
  /** Id → slug lookups for writing filters into an address — loaded on
   *  first use. */
  slugs: () => Promise<SlugLookups>;
}

/** Turn a list of filter nodes into one `where`, or `{}` when empty. */
export async function filterWhere(
  filter: IssueFilter | null | undefined,
  workspaceId: string,
) {
  if (!filter || filter.rules.length === 0) return {};
  return toIssueWhere(filter, await filterContext({ workspaceId }));
}

export async function buildCtx(
  target: DashboardTarget,
  resolved: Resolved,
  userId: string,
  range: RangeKey,
  scope: DashboardScope,
): Promise<Ctx> {
  const window = windowFor(range);
  const [statuses, priorities, types, projects, viewWhere, fields] =
    await Promise.all([
      getStatuses(resolved.workspaceId),
      getPriorities(resolved.workspaceId),
      getIssueTypes(resolved.workspaceId),
      db.project.findMany({
        where: { id: { in: resolved.projectIds } },
        select: { id: true, prefix: true },
      }),
      filterWhere(resolved.viewFilter, resolved.workspaceId),
      db.customField.findMany({
        where: { workspaceId: resolved.workspaceId },
        select: { id: true, key: true, type: true, options: true },
      }),
    ]);
  const ids = (cats: string[]) =>
    statuses.filter((s) => cats.includes(s.category)).map((s) => s.id);

  const place = await placeOf(resolved.workspaceId, resolved.projectId);
  let slugs: Promise<SlugLookups> | null = null;
  const loadSlugs = async (): Promise<SlugLookups> => {
    const [members, labels, allProjects, customFields] = await Promise.all([
      db.workspaceMember.findMany({
        where: { workspaceId: resolved.workspaceId },
        select: { user: { select: { id: true, handle: true } } },
      }),
      db.label.findMany({
        where: { workspaceId: resolved.workspaceId },
        select: { id: true, slug: true },
      }),
      db.project.findMany({
        where: { workspaceId: resolved.workspaceId },
        select: { id: true, slug: true },
      }),
      db.customField.findMany({
        where: { workspaceId: resolved.workspaceId },
        select: { id: true, key: true, type: true },
      }),
    ]);
    return {
      priorities: priorities.map((p) => ({ id: p.id, key: p.key })),
      members: members.map((m) => ({ id: m.user.id, handle: m.user.handle })),
      labels,
      projects: allProjects,
      customFields,
    };
  };

  return {
    resolved,
    userId,
    scope,
    targetKey: `${target.kind}:${target.id}`,
    boardBase:
      resolved.projectId && place.slug
        ? projectPath(resolved.workspaceId, place.slug, "")
        : workspacePath(resolved.workspaceId, "issues"),
    slugs: () => {
      slugs ??= loadSlugs();
      return slugs;
    },
    base: {
      AND: [
        { projectId: { in: resolved.projectIds } },
        // Archived issues are out of every count.
        { archivedAt: null },
        scope === "mine" ? { assigneeId: userId } : {},
        viewWhere,
      ],
    },
    window,
    previous: previousWindow(window, range),
    closed: ids(["completed", "canceled"]),
    started: ids(["started"]),
    rules: new Map(
      resolved.projectIds.map((id) => [
        id,
        projectRules(id, statuses, priorities),
      ]),
    ),
    completed: ids(["completed"]),
    statuses,
    priorities,
    types,
    prefixes: new Map(projects.map((p) => [p.id, p.prefix])),
    statusById: new Map(statuses.map((s) => [s.id, s])),
    customFields: new Map(
      fields.map((f) => [f.id, { ...f, options: toOptions(f.options) }]),
    ),
  };
}

export function mapIssue(ctx: Ctx, row: IssueRow): Promise<DashboardIssue> {
  const status = ctx.statusById.get(row.status);
  return (async () => ({
    id: row.id,
    ref: `${ctx.prefixes.get(row.projectId) ?? "?"}-${row.key}`,
    title: row.title,
    statusName: status?.name ?? row.status,
    statusColor: status?.color ?? "#8a9099",
    priority: row.priority,
    assignee: row.assignee ? await mapUser(row.assignee) : null,
    updated: row.updated.getTime(),
    dueDate: row.dueDate?.getTime() ?? null,
    storyPoints: row.storyPoints,
  }))();
}
