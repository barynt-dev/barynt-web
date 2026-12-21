import type { Prisma } from "@/lib/generated/prisma/client";
import {
  attentionLevels,
  offeredIn,
  type PriorityLike,
  reviewStatusId,
  type StatusLike,
} from "@/lib/workflow-values";

// Each project offers its own statuses and priorities (BARY-280), so the
// dashboard decides "In review", "Urgent" and "Needs attention" per project
// and joins the answers (BARY-281). Pure: no database access.

/** What a project's own statuses and priorities say (BARY-281). */
export interface ProjectRules {
  /** The status "In review" counts (`reviewStatusId`), if any. */
  review: string | null;
  /** The levels "Needs attention" lists (`attentionLevels`). */
  attention: number[];
  /** The levels marked urgent. */
  urgent: number[];
}

export function projectRules(
  projectId: string,
  statuses: readonly StatusLike[],
  priorities: readonly PriorityLike[],
): ProjectRules {
  const offered = statuses.filter((s) => offeredIn(s, projectId));
  const levels = priorities.filter((p) => offeredIn(p, projectId));
  return {
    review: reviewStatusId(offered) ?? null,
    attention: attentionLevels(levels),
    urgent: levels.filter((p) => p.urgent).map((p) => p.id),
  };
}

/**
 * One `where` for a rule that differs per project: the issues of each project
 * whose `field` is among that project's values. Projects with the same values
 * share a branch. Matches nothing when no project has any value.
 */
export function perProjectWhere(
  ctx: { rules: Map<string, ProjectRules> },
  field: "status" | "priority",
  pick: (rules: ProjectRules) => (string | number)[],
): Prisma.IssueWhereInput {
  const groups = new Map<
    string,
    { values: (string | number)[]; projectIds: string[] }
  >();
  for (const [projectId, rules] of ctx.rules) {
    const values = pick(rules);
    if (values.length === 0) continue;
    const key = JSON.stringify(values);
    const group = groups.get(key) ?? { values, projectIds: [] };
    group.projectIds.push(projectId);
    groups.set(key, group);
  }
  if (groups.size === 0) return { id: { in: [] } };
  return {
    OR: [...groups.values()].map(({ values, projectIds }) => ({
      projectId: { in: projectIds },
      [field]: { in: values },
    })),
  };
}

/** Every value `pick` yields across the projects, for a board link. */
export function perProjectValues<T extends string | number>(
  ctx: { rules: Map<string, ProjectRules> },
  pick: (rules: ProjectRules) => T[],
): T[] {
  return [...new Set([...ctx.rules.values()].flatMap(pick))];
}
