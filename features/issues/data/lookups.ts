import { cache } from "react";
import { db } from "@/lib/db";
import {
  currentUserCanEnterWorkspace,
  currentUserId,
  visibleProjectIds,
} from "@/lib/permissions";
import { WORKSPACE_GUEST_ROLE_KEY } from "@/lib/rbac/roles";
import { STATUS_ORDER, TYPE_ORDER } from "@/lib/statuses";
import { resolveAvatarUrl } from "@/lib/storage";
import type {
  IssueType,
  Label,
  Priority,
  Project,
  Role,
  Status,
  Team,
  User,
} from "@/types";

// ── Cached queries (deduplicated per request) ─────────────────────────────────
//
// Every query checks for itself — a layout only protects the pages beneath
// it, not every function call (see docs/dev/permissions.md, "Enforcement"). Two checks
// occur here:
//
//   `currentUserCanEnterWorkspace`  does this person belong in the workspace at all?
//   `visibleProjectIds`             which projects are they allowed to see in it?
//
// Both fail empty instead of throwing: these queries run in server
// components that render in parallel with the layout — an exception there
// would surface as a 500 before the layout's `notFound()` can take effect.
// Empty data, by contrast, leads to the correct result via the existing
// `if (!me) notFound()` paths.
export const getWorkspace = cache(async (id: string) => {
  // Suspended workspaces (locked by a platform admin) are unreachable
  // through normal app access → the layouts handle them via notFound().
  const workspace = await db.workspace.findFirst({
    where: { id, suspended: false },
    select: { id: true, name: true, color: true, avatarKey: true },
  });
  if (!workspace) return null;

  const { avatarKey, ...rest } = workspace;
  return { ...rest, avatarUrl: await resolveAvatarUrl(avatarKey) };
});

export const getUserWorkspaces = cache(async (userId: string) => {
  const rows = await db.workspaceMember.findMany({
    where: { userId },
    include: {
      workspace: {
        select: { id: true, name: true, color: true, avatarKey: true },
      },
    },
    orderBy: { workspace: { name: "asc" } },
  });
  return Promise.all(
    rows.map(async (r) => {
      const { avatarKey, ...rest } = r.workspace;
      return { ...rest, avatarUrl: await resolveAvatarUrl(avatarKey) };
    }),
  );
});

export const getProjects = cache(
  async (workspaceId: string): Promise<Project[]> => {
    // The project list is the navigation for the entire app — whatever's
    // missing here also won't show up in the sidebar, tab bar, or search.
    // That's why the visibility rule belongs here, not scattered across
    // every individual page.
    const visible = await visibleProjectIds(workspaceId);
    if (visible.size === 0) return [];

    const rows = await db.project.findMany({
      where: { workspaceId, id: { in: [...visible] } },
      orderBy: { name: "asc" },
    });
    return Promise.all(
      rows.map(async (p) => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        prefix: p.prefix,
        color: p.color,
        avatarUrl: await resolveAvatarUrl(p.avatarKey),
        hiddenDetailFields: p.hiddenDetailFields,
        allowsPublicLinks: p.visibility === "public" && !p.archivedAt,
      })),
    );
  },
);

export const getMembers = cache(
  async (workspaceId: string): Promise<User[]> => {
    // The member list carries names and email addresses — it's nobody
    // outside's business. `getMe()` also reads it, so an empty list leads
    // straight to the pages' `notFound()` there too.
    if (!(await currentUserCanEnterWorkspace(workspaceId))) return [];

    const rows = await db.workspaceMember.findMany({
      where: { workspaceId },
      include: { user: true, role: { select: { key: true, rank: true } } },
      orderBy: [{ user: { firstName: "asc" } }, { user: { lastName: "asc" } }],
    });
    const actorId = await currentUserId();
    const actor = rows.find((m) => m.user.id === actorId);
    const hideEmails =
      !actor || actor.pending || actor.role.key === WORKSPACE_GUEST_ROLE_KEY;
    return Promise.all(
      rows.map(async (m) => {
        const image =
          (await resolveAvatarUrl(m.user.avatarKey)) ?? m.user.image;
        return {
          id: m.user.id,
          firstName: m.user.firstName,
          lastName: m.user.lastName,
          handle: m.user.handle,
          email: hideEmails && actorId !== m.user.id ? null : m.user.email,
          color: m.user.color,
          ...(image ? { image } : {}),
          role: m.role.key,
          roleRank: m.role.rank,
          pending: m.pending,
        };
      }),
    );
  },
);

export const getLabels = cache(
  async (workspaceId: string): Promise<Label[]> => {
    // Workspace labels apply everywhere, project labels only there — and a
    // project someone isn't allowed to see doesn't reveal its labels either.
    const visible = await visibleProjectIds(workspaceId);
    const rows = await db.label.findMany({
      where: {
        workspaceId,
        OR: [{ projectId: null }, { projectId: { in: [...visible] } }],
      },
      orderBy: { name: "asc" },
      // Where a workspace label is hidden belongs to the label — the
      // picker on an issue knows only this one list and needs to be able
      // to tell from it what applies in its own project.
      include: hiddenIn(visible),
    });
    return rows.map((l) => ({
      id: l.id,
      name: l.name,
      slug: l.slug,
      color: l.color,
      projectId: l.projectId ?? null,
      hiddenIn: l.hiddenIn.map((h) => h.projectId),
    }));
  },
);

// A workspace's own values (BARY-280). Workspace-wide ones apply everywhere,
// project ones only there — and, as with labels, a project someone isn't
// allowed to see doesn't reveal its values either. A picker narrows the list
// to one project with `hiddenIn`/`projectId`. `id` is the key issues store,
// not the row id.

/** Which of `projectIds` hide a value — never the ids of projects the
 *  person can't see (BARY-283). */
function hiddenIn(projectIds: Iterable<string>) {
  return {
    hiddenIn: {
      where: { projectId: { in: [...projectIds] } },
      select: { projectId: true },
    },
  };
}

/** Workspace-wide rows plus those of `projectIds`. */
function ownedBy(workspaceId: string, projectIds: Iterable<string>) {
  return {
    workspaceId,
    OR: [{ projectId: null }, { projectId: { in: [...projectIds] } }],
  };
}

async function loadStatuses(
  workspaceId: string,
  projectIds: Iterable<string>,
): Promise<Status[]> {
  const rows = await db.status.findMany({
    where: ownedBy(workspaceId, projectIds),
    orderBy: STATUS_ORDER,
    include: hiddenIn(projectIds),
  });
  return rows.map((s) => ({
    id: s.key,
    name: s.name,
    short: s.short,
    color: s.color,
    isColumn: s.isColumn,
    category: s.category,
    icon: s.icon,
    isDefault: s.isDefault,
    projectId: s.projectId,
    hiddenIn: s.hiddenIn.map((h) => h.projectId),
  }));
}

async function loadPriorities(
  workspaceId: string,
  projectIds: Iterable<string>,
): Promise<Priority[]> {
  const rows = await db.priority.findMany({
    where: ownedBy(workspaceId, projectIds),
    orderBy: { level: "asc" },
    include: hiddenIn(projectIds),
  });
  return rows.map((p) => ({
    id: p.level,
    key: p.key,
    name: p.name,
    color: p.color,
    icon: p.icon,
    urgent: p.urgent,
    projectId: p.projectId,
    hiddenIn: p.hiddenIn.map((h) => h.projectId),
  }));
}

async function loadIssueTypes(
  workspaceId: string,
  projectIds: Iterable<string>,
): Promise<IssueType[]> {
  const rows = await db.issueType.findMany({
    where: ownedBy(workspaceId, projectIds),
    orderBy: TYPE_ORDER,
    include: hiddenIn(projectIds),
  });
  return rows.map((t) => ({
    id: t.key,
    name: t.name,
    color: t.color,
    icon: t.icon,
    projectId: t.projectId,
    hiddenIn: t.hiddenIn.map((h) => h.projectId),
  }));
}

/** The statuses the signed-in person may see in the workspace. */
export const getStatuses = cache(
  async (workspaceId: string): Promise<Status[]> =>
    loadStatuses(workspaceId, await visibleProjectIds(workspaceId)),
);

export const getPriorities = cache(
  async (workspaceId: string): Promise<Priority[]> =>
    loadPriorities(workspaceId, await visibleProjectIds(workspaceId)),
);

export const getIssueTypes = cache(
  async (workspaceId: string): Promise<IssueType[]> =>
    loadIssueTypes(workspaceId, await visibleProjectIds(workspaceId)),
);

/**
 * The values one project offers, without asking who is looking — for the
 * public issue page (`shared-issue.ts`), whose visitor has no session. The
 * share link itself is the permission to see that one project's issue.
 */
export async function projectWorkflowValues(
  workspaceId: string,
  projectId: string,
): Promise<{ statuses: Status[]; priorities: Priority[]; types: IssueType[] }> {
  const [statuses, priorities, types] = await Promise.all([
    loadStatuses(workspaceId, [projectId]),
    loadPriorities(workspaceId, [projectId]),
    loadIssueTypes(workspaceId, [projectId]),
  ]);
  return { statuses, priorities, types };
}

/**
 * The roles assignable in the workspace: the shared system roles of the
 * WORKSPACE scope plus this workspace's own custom-created ones. For
 * project roles, see `getProjectMembersView`.
 */
export const getRoles = cache(async (workspaceId: string): Promise<Role[]> => {
  const rows = await db.role.findMany({
    where: { scope: "WORKSPACE", OR: [{ system: true }, { workspaceId }] },
    orderBy: { rank: "desc" },
  });
  // `id` is the stable role key that the UI uses as its value.
  return rows.map((r) => ({
    id: r.key,
    name: r.name,
    desc: r.desc,
    rank: r.rank,
  }));
});

export const getTeams = cache(async (workspaceId: string): Promise<Team[]> => {
  // Same as the member list: a team names its members.
  if (!(await currentUserCanEnterWorkspace(workspaceId))) return [];

  const rows = await db.team.findMany({
    where: { workspaceId },
    include: {
      members: { select: { userId: true } },
      projects: { select: { projectId: true } },
    },
    orderBy: { name: "asc" },
  });
  return rows.map((t) => ({
    id: t.id,
    name: t.name,
    key: t.key,
    color: t.color,
    desc: t.desc,
    lead: t.leadId,
    members: t.members.map((m) => m.userId),
    projects: t.projects.map((p) => p.projectId),
  }));
});
