import "server-only";
import { cache } from "react";
import type { AboutData } from "@/features/dashboard/widgets/types";
import { db } from "@/lib/db";
import { projectSettingsPath, workspaceSettingsPath } from "@/lib/nav";
import { visibleProjectIds } from "@/lib/permissions";
import { resolveAvatarUrl } from "@/lib/storage";
import { mapUser, USER_SELECT } from "./context";
import { placeOf } from "./workspace";

export const aboutFor = cache(
  async (
    workspaceId: string,
    projectId: string | null,
  ): Promise<AboutData | null> => {
    // This workspace's statuses: the same key can mean another category
    // in another workspace (BARY-280).
    const statuses = await db.status.findMany({
      where: { workspaceId },
      select: { key: true, category: true },
    });
    const idsIn = (...cats: string[]) =>
      statuses.filter((s) => cats.includes(s.category)).map((s) => s.key);
    const notClosed = { notIn: idsIn("completed", "canceled") };
    /** Done, started and all-but-canceled within these projects. */
    const progressIn = async (projectIds: string[]) => {
      const scope = { projectId: { in: projectIds }, archivedAt: null };
      const [done, inProgress, total] = await Promise.all([
        db.issue.count({
          where: { ...scope, status: { in: idsIn("completed") } },
        }),
        db.issue.count({
          where: { ...scope, status: { in: idsIn("started") } },
        }),
        db.issue.count({
          where: { ...scope, status: { notIn: idsIn("canceled") } },
        }),
      ]);
      return { done, inProgress, total };
    };

    if (projectId) {
      const project = await db.project.findUnique({
        where: { id: projectId },
        select: {
          name: true,
          desc: true,
          color: true,
          avatarKey: true,
          prefix: true,
          createdAt: true,
          members: {
            select: { user: { select: USER_SELECT } },
            orderBy: { user: { firstName: "asc" } },
          },
        },
      });
      if (!project) return null;
      const [open, teams, progress] = await Promise.all([
        db.issue.count({
          where: { projectId, status: notClosed, archivedAt: null },
        }),
        db.teamProject.count({ where: { projectId } }),
        progressIn([projectId]),
      ]);
      return {
        kind: "project",
        name: project.name,
        desc: project.desc,
        color: project.color,
        avatarUrl: await resolveAvatarUrl(project.avatarKey),
        prefix: project.prefix,
        createdAt: project.createdAt.getTime(),
        members: await Promise.all(
          project.members.slice(0, 8).map((m) => mapUser(m.user)),
        ),
        memberCount: project.members.length,
        open,
        projects: null,
        teams,
        progress,
        links: [],
        editHref: (await placeOf(workspaceId, projectId)).project.has(
          "project.update",
        )
          ? projectSettingsPath(
              workspaceId,
              (await placeOf(workspaceId, projectId)).slug ?? "",
              "",
            )
          : null,
      };
    }

    const [workspace, visible] = await Promise.all([
      db.workspace.findUnique({
        where: { id: workspaceId },
        select: {
          name: true,
          desc: true,
          color: true,
          avatarKey: true,
          createdAt: true,
          links: {
            select: { id: true, label: true, url: true },
            orderBy: { position: "asc" },
          },
          members: {
            select: { user: { select: USER_SELECT } },
            orderBy: { user: { firstName: "asc" } },
          },
        },
      }),
      visibleProjectIds(workspaceId),
    ]);
    if (!workspace) return null;
    const [open, teams, progress] = await Promise.all([
      db.issue.count({
        where: {
          projectId: { in: [...visible] },
          status: notClosed,
          archivedAt: null,
        },
      }),
      db.team.count({ where: { workspaceId } }),
      progressIn([...visible]),
    ]);
    return {
      kind: "workspace",
      name: workspace.name,
      desc: workspace.desc,
      color: workspace.color,
      avatarUrl: await resolveAvatarUrl(workspace.avatarKey),
      prefix: null,
      createdAt: workspace.createdAt.getTime(),
      members: await Promise.all(
        workspace.members.slice(0, 8).map((m) => mapUser(m.user)),
      ),
      memberCount: workspace.members.length,
      open,
      projects: visible.size,
      teams,
      progress,
      links: workspace.links,
      editHref: (await placeOf(workspaceId, null)).workspace.has(
        "workspace.update",
      )
        ? workspaceSettingsPath(workspaceId, "")
        : null,
    };
  },
);
