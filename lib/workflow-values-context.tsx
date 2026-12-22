"use client";

import { createContext, useContext } from "react";
import type { StatusCategory } from "./status-category";
import type { MoveActor, WorkflowRuleLite } from "./workflow-rules";

/** What the icons need to know about a status, a priority and an issue type. */
export interface WorkflowValues {
  statuses: {
    id: string;
    category: StatusCategory;
    color: string;
    icon: string | null;
    projectId?: string | null;
    hiddenIn?: string[];
  }[];
  priorities: {
    id: number;
    urgent: boolean;
    icon: string | null;
    projectId: string | null;
  }[];
  types: { id: string; color: string; icon: string | null }[];
  /** The workflow rules of the workspace and its visible projects (BARY-285). */
  rules?: WorkflowRuleLite[];
  /** The viewer's role per project, for the role rules. */
  access?: Record<string, MoveActor>;
  /** Project role names by key, for "only …" hints. */
  roleNames?: Record<string, string>;
}

const EMPTY: WorkflowValues = { statuses: [], priorities: [], types: [] };

const Ctx = createContext<WorkflowValues>(EMPTY);

/**
 * The workspace's statuses, priorities and issue types (BARY-281). The
 * workspace layout fills this once, so `StatusIcon`, `PriorityIcon` and
 * `TypeIcon` can find a value's icon and category from its key alone.
 * Outside a provider (the public share page, a test) the lists are empty,
 * and callers pass what the icon needs themselves.
 */
export function WorkflowValuesProvider({
  value,
  children,
}: {
  value: WorkflowValues;
  children: React.ReactNode;
}) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWorkflowValues(): WorkflowValues {
  return useContext(Ctx);
}
