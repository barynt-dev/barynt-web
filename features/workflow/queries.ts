import "server-only";
import { db } from "@/lib/db";
import { hasPermission } from "@/lib/permissions";
import { STATUS_ORDER, TYPE_ORDER } from "@/lib/statuses";
import { issueCounts } from "./references";
import { loadWorkflowRules } from "./rules";
import type { WorkflowRulesView, WorkflowSettingsView } from "./types";

/**
 * The statuses, priorities and issue types for the settings pages, each
 * with how many issues use it. For the workspace: its own values. For a
 * project (BARY-283): the workspace's, each marked hidden or not there,
 * plus the project's own; counts are the project's issues. `null` without
 * `config.manage` in that scope.
 */
export async function getWorkflowSettingsView(
  workspaceId: string,
  projectId?: string,
): Promise<WorkflowSettingsView | null> {
  if (projectId) {
    const project = await db.project.findUnique({
      where: { id: projectId },
      select: { workspaceId: true },
    });
    if (project?.workspaceId !== workspaceId) return null;
    if (!(await hasPermission("config.manage", { projectId }))) return null;
  } else if (!(await hasPermission("config.manage", { workspaceId })))
    return null;

  const scope = projectId
    ? { workspaceId, OR: [{ projectId: null }, { projectId }] }
    : { workspaceId, projectId: null };
  // Whether the project hides a workspace value (none to look at without
  // a project: no row has an empty project id).
  const hiddenIn = {
    hiddenIn: {
      where: { projectId: projectId ?? "" },
      select: { projectId: true },
    },
  };
  const [statuses, priorities, types, statusUse, priorityUse, typeUse] =
    await Promise.all([
      db.status.findMany({
        where: scope,
        orderBy: STATUS_ORDER,
        include: hiddenIn,
      }),
      db.priority.findMany({
        where: scope,
        orderBy: { level: "asc" },
        include: hiddenIn,
      }),
      db.issueType.findMany({
        where: scope,
        orderBy: TYPE_ORDER,
        include: hiddenIn,
      }),
      issueCounts(db, workspaceId, "status", projectId),
      issueCounts(db, workspaceId, "priority", projectId),
      issueCounts(db, workspaceId, "type", projectId),
    ]);

  return {
    statuses: statuses.map((s) => ({
      id: s.id,
      projectId: s.projectId,
      hidden: s.hiddenIn.length > 0,
      key: s.key,
      name: s.name,
      short: s.short,
      color: s.color,
      icon: s.icon,
      category: s.category,
      isColumn: s.isColumn,
      isDefault: s.isDefault,
      position: s.position,
      issueCount: statusUse.get(s.key) ?? 0,
    })),
    priorities: priorities.map((p) => ({
      id: p.id,
      projectId: p.projectId,
      hidden: p.hiddenIn.length > 0,
      key: p.key,
      level: p.level,
      name: p.name,
      color: p.color,
      icon: p.icon,
      urgent: p.urgent,
      issueCount: priorityUse.get(p.level) ?? 0,
    })),
    types: types.map((t) => ({
      id: t.id,
      projectId: t.projectId,
      hidden: t.hiddenIn.length > 0,
      key: t.key,
      name: t.name,
      color: t.color,
      icon: t.icon,
      position: t.position,
      issueCount: typeUse.get(t.key) ?? 0,
    })),
  };
}

/**
 * The workflow page (BARY-285): the statuses a scope offers and the rules on
 * them. In a project the workspace's rules come along (read-only there) with
 * the project's own. `null` without `config.manage` in that scope.
 */
export async function getWorkflowRulesView(
  workspaceId: string,
  projectId?: string,
): Promise<WorkflowRulesView | null> {
  if (projectId) {
    const project = await db.project.findUnique({
      where: { id: projectId },
      select: { workspaceId: true },
    });
    if (project?.workspaceId !== workspaceId) return null;
    if (!(await hasPermission("config.manage", { projectId }))) return null;
  } else if (!(await hasPermission("config.manage", { workspaceId })))
    return null;

  const [statuses, rules, roles] = await Promise.all([
    db.status.findMany({
      where: projectId
        ? {
            workspaceId,
            OR: [
              { projectId: null, hiddenIn: { none: { projectId } } },
              { projectId },
            ],
          }
        : { workspaceId, projectId: null },
      orderBy: STATUS_ORDER,
    }),
    loadWorkflowRules(workspaceId, projectId ?? null),
    db.role.findMany({
      where: {
        scope: "PROJECT",
        key: { not: "blocked" },
        OR: [
          { system: true },
          { workspaceId, projectId: null },
          ...(projectId ? [{ projectId }] : []),
        ],
      },
      select: { key: true, name: true },
      orderBy: { rank: "desc" },
    }),
  ]);

  return {
    workspaceId,
    projectId: projectId ?? null,
    statuses: statuses.map((s) => ({
      id: s.key,
      name: s.name,
      color: s.color,
      icon: s.icon,
      category: s.category,
      projectId: s.projectId,
    })),
    rules,
    roles,
  };
}
