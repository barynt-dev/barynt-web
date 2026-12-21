import "server-only";
import { db } from "@/lib/db";
import { hasPermission } from "@/lib/permissions";
import { issueCounts } from "./references";
import type { WorkflowSettingsView } from "./types";

/**
 * The workspace-wide statuses, priorities and issue types for the workflow
 * settings, each with how many issues use it. `null` without
 * `config.manage`. Project-only values are managed in the project's own
 * settings (BARY-283).
 */
export async function getWorkflowSettingsView(
  workspaceId: string,
): Promise<WorkflowSettingsView | null> {
  if (!(await hasPermission("config.manage", { workspaceId }))) return null;

  const scope = { workspaceId, projectId: null };
  const [statuses, priorities, types, statusUse, priorityUse, typeUse] =
    await Promise.all([
      db.status.findMany({
        where: scope,
        orderBy: [{ position: "asc" }, { key: "asc" }],
      }),
      db.priority.findMany({ where: scope, orderBy: { level: "asc" } }),
      db.issueType.findMany({
        where: scope,
        orderBy: [{ position: "asc" }, { key: "asc" }],
      }),
      issueCounts(db, workspaceId, "status"),
      issueCounts(db, workspaceId, "priority"),
      issueCounts(db, workspaceId, "type"),
    ]);

  return {
    statuses: statuses.map((s) => ({
      id: s.id,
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
      key: t.key,
      name: t.name,
      color: t.color,
      icon: t.icon,
      position: t.position,
      issueCount: typeUse.get(t.key) ?? 0,
    })),
  };
}
