import type { StatusCategory } from "@/lib/status-category";

// The workflow settings page (BARY-282): a workspace's own statuses,
// priorities and issue types. `id` is the row id here, unlike in the rest of
// the app, where a value's `id` is the key issues store: these rows are
// edited, and a key never changes.

export interface WorkflowStatusRow {
  id: string;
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
  /** The workspace would be left without a `completed` status. */
  | "last_completed"
  /** …or without an open one (backlog, unstarted or started). */
  | "last_open"
  /** …or without any issue type. */
  | "last_type"
  /** "No priority" (level 0) can't be removed or moved. */
  | "no_priority_locked"
  /** Issues use the value, and no valid replacement was given. */
  | "replacement_invalid";

export type WorkflowResult = { ok: true } | { error: WorkflowError };
