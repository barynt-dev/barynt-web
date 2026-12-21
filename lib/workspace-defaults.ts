import type { StatusCategory } from "./status-category";
import { uid } from "./utils/id";

// The values every new workspace starts with — its own copy, which it can
// change afterwards (BARY-280). `id` in these lists is the key issues store
// (`Issue.status`, `Issue.type`) or, for priorities, the level
// (`Issue.priority`); the database rows get ids of their own
// (`defaultWorkflowRows`).

export const DEFAULT_STATUSES: {
  id: string;
  name: string;
  short: string;
  color: string;
  isColumn: boolean;
  position: number;
  category: StatusCategory;
  /** Only where the category's icon (`lib/workflow-values`) won't do. */
  icon?: string;
}[] = [
  {
    id: "backlog",
    name: "Backlog",
    short: "Backlog",
    color: "#8a9099",
    isColumn: true,
    position: 0,
    category: "backlog",
  },
  {
    id: "todo",
    name: "Todo",
    short: "Todo",
    color: "#b8bcc4",
    isColumn: true,
    position: 1,
    category: "unstarted",
  },
  {
    id: "in_progress",
    name: "In Progress",
    short: "Progress",
    color: "#e2b340",
    isColumn: true,
    position: 2,
    category: "started",
  },
  {
    id: "in_review",
    name: "In Review",
    short: "Review",
    color: "#5b9bd5",
    isColumn: true,
    position: 3,
    category: "started",
    // Tells review apart from "In Progress", which has the same category.
    icon: "lucide:scan-eye",
  },
  {
    id: "done",
    name: "Done",
    short: "Done",
    color: "#5ab98a",
    isColumn: true,
    position: 4,
    category: "completed",
  },
  {
    id: "canceled",
    name: "Canceled",
    short: "Canceled",
    color: "#7a7f87",
    isColumn: false,
    position: 5,
    category: "canceled",
  },
];

export const DEFAULT_PRIORITIES: {
  id: number;
  key: string;
  name: string;
  color: string;
  position: number;
}[] = [
  { id: 0, key: "none", name: "No priority", color: "#8a9099", position: 0 },
  { id: 1, key: "low", name: "Low", color: "#3b9d6e", position: 1 },
  { id: 2, key: "medium", name: "Medium", color: "#e2b340", position: 2 },
  { id: 3, key: "high", name: "High", color: "#d5733b", position: 3 },
  { id: 4, key: "urgent", name: "Urgent", color: "#e05252", position: 4 },
];

export const DEFAULT_ISSUE_TYPES = [
  {
    id: "feature",
    name: "Feature",
    color: "#6e63e6",
    position: 0,
    icon: "lucide:sparkles",
  },
  {
    id: "bug",
    name: "Bug",
    color: "#e5664a",
    position: 1,
    icon: "lucide:bug",
  },
  {
    id: "improvement",
    name: "Improvement",
    color: "#3b9d6e",
    position: 2,
    icon: "lucide:trending-up",
  },
  {
    id: "task",
    name: "Task",
    color: "#3b7bd5",
    position: 3,
    icon: "lucide:square-check-big",
  },
  {
    id: "chore",
    name: "Chore",
    color: "#8a7f6b",
    position: 4,
    icon: "lucide:wrench",
  },
];

/** Priorities at or above this level count as urgent in the defaults —
 *  the rule the code hard-wired before priorities became editable. */
const DEFAULT_URGENT_LEVEL = 4;

/**
 * The rows for a new workspace's statuses, priorities and issue types — the
 * defaults above, each with a fresh row id. Pure, so the seed, the bootstrap
 * and both ways of creating a workspace (app and API) share it.
 */
export function defaultWorkflowRows(workspaceId: string) {
  return {
    statuses: DEFAULT_STATUSES.map(({ id, ...s }) => ({
      ...s,
      id: uid("st"),
      workspaceId,
      key: id,
    })),
    priorities: DEFAULT_PRIORITIES.map(({ id, key, name, color }) => ({
      id: uid("pr"),
      workspaceId,
      key,
      level: id,
      name,
      color,
      urgent: id >= DEFAULT_URGENT_LEVEL,
    })),
    issueTypes: DEFAULT_ISSUE_TYPES.map(({ id, ...t }) => ({
      ...t,
      id: uid("it"),
      workspaceId,
      key: id,
    })),
  };
}

// Default roles & permissions live in lib/rbac.ts (single source of truth)
// and are created per workspace via lib/rbac-provision.ts.
