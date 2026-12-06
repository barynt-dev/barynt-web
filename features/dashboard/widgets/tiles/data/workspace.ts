import "server-only";
import { cache } from "react";
import type {
  LabelRow,
  RoleGroup,
  WidgetData,
} from "@/features/dashboard/widgets/types";
import { db } from "@/lib/db";
import {
  projectPath,
  projectSettingsPath,
  workspacePath,
  workspaceSettingsPath,
} from "@/lib/nav";
import { accessFor, currentUserId } from "@/lib/permissions";
import {
  DEFAULT_WORKSPACE_ROLE_KEY,
  PROJECT_BLOCKED_ROLE_KEY,
  WORKSPACE_GUEST_ROLE_KEY,
  WORKSPACE_VIEWER_ROLE_KEY,
} from "@/lib/rbac";
import { resolveAvatarUrl } from "@/lib/storage";
import { type Ctx, mapUser, USER_SELECT } from "./context";

// ── What the old overview showed ────────────────────────────────────────────

/** The project's slug and the caller's permissions, in both contexts. */
export const placeOf = cache(
  async (workspaceId: string, projectId: string | null) => {
    const userId = await currentUserId();
    const [project, slug, workspace] = await Promise.all([
      projectId
        ? accessFor(userId, { projectId })
        : Promise.resolve(new Set<string>()),
      projectId
        ? db.project
            .findUnique({ where: { id: projectId }, select: { slug: true } })
            .then((row) => row?.slug ?? null)
        : Promise.resolve(null),
      accessFor(userId, { workspaceId }),
    ]);
    return {
      slug,
      project: project as { has: (key: string) => boolean },
      workspace: workspace as { has: (key: string) => boolean },
    };
  },
);

/** Workspace roles that mean "contributes" or "reads along" — without
 *  `member.view` only the others (leadership) are listed. */
const WS_ROSTER_ROLE_KEYS = new Set<string>([
  DEFAULT_WORKSPACE_ROLE_KEY,
  WORKSPACE_VIEWER_ROLE_KEY,
  WORKSPACE_GUEST_ROLE_KEY,
]);

/** The list page of the dashboard's place, filtered to open issues. */
function openListHref(
  workspaceId: string,
  projectSlug: string | null,
  params: Record<string, string>,
): string {
  const base = projectSlug
    ? projectPath(workspaceId, projectSlug, "list")
    : workspacePath(workspaceId, "issues/list");
  const query = new URLSearchParams({
    ...params,
    "statusCategory.not": "completed,canceled",
  });
  return `${base}?${query}`;
}

export async function members(ctx: Ctx): Promise<WidgetData> {
  const { workspaceId, projectId } = ctx.resolved;
  const place = await placeOf(workspaceId, projectId);
  const select = {
    user: { select: USER_SELECT },
    role: { select: { key: true, name: true, rank: true } },
  } as const;
  const rows = await (projectId
    ? db.projectMember.findMany({
        // Locked out of the project isn't "a member" to show off.
        where: {
          projectId,
          role: { key: { not: PROJECT_BLOCKED_ROLE_KEY } },
        },
        select,
        orderBy: { user: { firstName: "asc" } },
      })
    : db.workspaceMember.findMany({
        where: { workspaceId },
        select,
        orderBy: { user: { firstName: "asc" } },
      }));
  const seeAll = projectId ? true : place.workspace.has("member.view");
  const groups = new Map<string, RoleGroup>();
  for (const row of rows) {
    if (!seeAll && WS_ROSTER_ROLE_KEYS.has(row.role.key)) continue;
    const group = groups.get(row.role.key) ?? {
      key: row.role.key,
      name: row.role.name,
      rank: row.role.rank,
      members: [],
    };
    group.members.push({
      user: await mapUser(row.user),
      href: openListHref(workspaceId, place.slug, {
        assignee: row.user.handle,
      }),
    });
    groups.set(row.role.key, group);
  }
  return {
    type: "members",
    groups: [...groups.values()].sort((a, b) => b.rank - a.rank),
    total: seeAll
      ? rows.length
      : [...groups.values()].reduce((n, g) => n + g.members.length, 0),
    href: projectId
      ? projectPath(workspaceId, place.slug ?? "", "members")
      : seeAll
        ? workspacePath(workspaceId, "members")
        : null,
  };
}

export async function teams(ctx: Ctx): Promise<WidgetData> {
  const { workspaceId, projectId } = ctx.resolved;
  const place = await placeOf(workspaceId, projectId);
  const rows = await db.team.findMany({
    where: projectId ? { projects: { some: { projectId } } } : { workspaceId },
    select: {
      id: true,
      name: true,
      key: true,
      color: true,
      lead: { select: USER_SELECT },
      members: {
        select: { user: { select: USER_SELECT } },
        orderBy: { user: { firstName: "asc" } },
      },
    },
    orderBy: { name: "asc" },
  });
  return {
    type: "teams",
    teams: await Promise.all(
      rows.map(async (row) => ({
        id: row.id,
        name: row.name,
        key: row.key,
        color: row.color,
        members: row.members.length,
        lead: row.lead ? await mapUser(row.lead) : null,
        people: await Promise.all(
          row.members.slice(0, 6).map((m) => mapUser(m.user)),
        ),
        href: row.members.length
          ? openListHref(workspaceId, place.slug, {
              assignee: row.members.map((m) => m.user.handle).join(","),
            })
          : null,
      })),
    ),
    href: workspacePath(workspaceId, "teams"),
  };
}

export async function labels(ctx: Ctx): Promise<WidgetData> {
  const { workspaceId, projectId } = ctx.resolved;
  const place = await placeOf(workspaceId, projectId);
  const [rows, issues] = await Promise.all([
    db.label.findMany({
      where: projectId
        ? {
            OR: [
              { projectId },
              {
                projectId: null,
                workspaceId,
                hiddenIn: { none: { projectId } },
              },
            ],
          }
        : { workspaceId, projectId: null },
      select: {
        id: true,
        name: true,
        color: true,
        slug: true,
        projectId: true,
      },
      orderBy: { name: "asc" },
    }),
    db.issue.findMany({
      where: { AND: [ctx.base, { status: { notIn: ctx.closed } }] },
      select: { labels: true },
    }),
  ]);
  const counts = new Map<string, number>();
  for (const issue of issues)
    for (const id of issue.labels) counts.set(id, (counts.get(id) ?? 0) + 1);
  const list: LabelRow[] = rows
    .map((row) => ({
      id: row.id,
      name: row.name,
      color: row.color,
      open: counts.get(row.id) ?? 0,
      own: row.projectId !== null,
      href: openListHref(workspaceId, place.slug, { label: row.slug }),
    }))
    .sort((a, b) => b.open - a.open || a.name.localeCompare(b.name));
  const canCreate = projectId
    ? place.project.has("label.create")
    : place.workspace.has("label.create");
  return {
    type: "labels",
    labels: list,
    projectId,
    workspaceId,
    canCreate,
    href: canCreate
      ? projectId
        ? projectSettingsPath(workspaceId, place.slug ?? "", "labels")
        : workspaceSettingsPath(workspaceId, "labels")
      : null,
  };
}

export async function projects(ctx: Ctx): Promise<WidgetData> {
  const { workspaceId, projectIds } = ctx.resolved;
  const [rows, open] = await Promise.all([
    db.project.findMany({
      where: { id: { in: projectIds }, archivedAt: null },
      select: {
        id: true,
        name: true,
        slug: true,
        prefix: true,
        color: true,
        avatarKey: true,
      },
      orderBy: { name: "asc" },
    }),
    db.issue.groupBy({
      by: ["projectId"],
      where: { AND: [ctx.base, { status: { notIn: ctx.closed } }] },
      _count: { _all: true },
    }),
  ]);
  const openBy = new Map(open.map((row) => [row.projectId, row._count._all]));
  return {
    type: "projects",
    projects: await Promise.all(
      rows.map(async (row) => ({
        id: row.id,
        name: row.name,
        prefix: row.prefix,
        color: row.color,
        avatarUrl: await resolveAvatarUrl(row.avatarKey),
        open: openBy.get(row.id) ?? 0,
        href: projectPath(workspaceId, row.slug, "overview"),
      })),
    ),
    href: workspacePath(workspaceId, "projects"),
  };
}

export async function links(workspaceId: string): Promise<WidgetData> {
  const place = await placeOf(workspaceId, null);
  const rows = await db.workspaceLink.findMany({
    where: { workspaceId },
    select: { id: true, label: true, url: true },
    orderBy: { position: "asc" },
  });
  return {
    type: "links",
    links: rows,
    href: place.workspace.has("workspace.update")
      ? workspaceSettingsPath(workspaceId, "")
      : null,
  };
}
