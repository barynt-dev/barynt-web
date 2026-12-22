import type { StatusCategory } from "@/lib/status-category";
import type { WorkflowRuleLite } from "@/lib/workflow-rules";

// The workflow settings page (BARY-282): a workspace's own statuses,
// priorities and issue types. `id` is the row id here, unlike in the rest of
// the app, where a value's `id` is the key issues store: these rows are
// edited, and a key never changes.

export interface WorkflowStatusRow {
  id: string;
  /** `null` for a workspace value, else the project it belongs to. */
  projectId: string | null;
  /** In a project's settings: a workspace value that project hides. */
  hidden: boolean;
  key: string;
  name: string;
  short: string;
  color: string;
  icon: string | null;
  category: StatusCategory;
  isColumn: boolean;
  isDefault: boolean;
  position: number;
  /** Issues in this status, across the workspace. */
  issueCount: number;
}

export interface WorkflowPriorityRow {
  id: string;
  /** `null` for a workspace value, else the project it belongs to. */
  projectId: string | null;
  /** In a project's settings: a workspace value that project hides. */
  hidden: boolean;
  key: string;
  /** What `Issue.priority` stores; higher is more important, 0 is none. */
  level: number;
  name: string;
  color: string;
  icon: string | null;
  urgent: boolean;
  issueCount: number;
}

export interface WorkflowTypeRow {
  id: string;
  /** `null` for a workspace value, else the project it belongs to. */
  projectId: string | null;
  /** In a project's settings: a workspace value that project hides. */
  hidden: boolean;
  key: string;
  name: string;
  color: string;
  icon: string | null;
  position: number;
  issueCount: number;
}

export interface WorkflowSettingsView {
  statuses: WorkflowStatusRow[];
  priorities: WorkflowPriorityRow[];
  types: WorkflowTypeRow[];
}

/** Why a change was refused; each has a message in `workflow.errors`. */
export type WorkflowError =
  | "not_found"
  | "name_invalid"
  | "short_invalid"
  | "color_invalid"
  | "icon_invalid"
  | "category_invalid"
  | "limit_reached"
  /** The workspace (or project) would be left without a `completed` status. */
  | "last_completed"
  /** …or without an open one (backlog, unstarted or started). */
  | "last_open"
  /** …or without any issue type. */
  | "last_type"
  /** "No priority" (level 0) can't be removed or moved. */
  | "no_priority_locked"
  /** Issues use the value, and no valid replacement was given. */
  | "replacement_invalid"
  /** A workflow rule names a status, role or field that isn't there. */
  | "rule_invalid";

export type WorkflowResult = { ok: true } | { error: WorkflowError };

/** A status as the workflow page shows it (BARY-285); `id` is its key. */
export interface WorkflowRuleStatus {
  id: string;
  name: string;
  color: string;
  icon: string | null;
  category: StatusCategory;
  /** Set: the project's own. */
  projectId: string | null;
}

/** The workflow page: the scope's statuses with their rules. */
export interface WorkflowRulesView {
  workspaceId: string;
  projectId: string | null;
  /** The statuses the scope offers, in board order. */
  statuses: WorkflowRuleStatus[];
  /** The workspace's rules, plus the project's own in a project. */
  rules: WorkflowRuleLite[];
  /** Project roles a role block can name. */
  roles: { key: string; name: string }[];
}
