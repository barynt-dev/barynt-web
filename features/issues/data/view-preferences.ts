import { cache } from "react";
import { getCurrentWorkspaceId } from "@/lib/current-workspace";
import { db } from "@/lib/db";
import { currentUserId } from "@/lib/permissions";

// ── Board/list display preference (BARY-33) ────────────────────────────────
//
// Which card/row fields the current person has hidden for themselves, on
// top of whatever the project already shows (`Project.hiddenDetailFields`,
// BARY-31). Two variants for the same reason `DashboardPreference` and
// `WorkspaceDashboardPreference` are two models: inside a project the
// setting is keyed by project, but the cross-project "my issues" board/list
// has no single project to key it by, only the workspace.

/** A project's board or list, as this person has configured it. */
export const getIssueViewPreference = cache(
  async (projectId: string, view: "board" | "list"): Promise<string[]> => {
    const userId = await currentUserId();
    if (!userId) return [];
    const pref = await db.issueViewPreference.findUnique({
      where: { userId_projectId_view: { userId, projectId, view } },
      select: { hiddenFields: true },
    });
    return pref?.hiddenFields ?? [];
  },
);

/** The cross-project "my issues" board or list, as this person has configured it. */
export const getMyIssuesViewPreference = cache(
  async (view: "board" | "list"): Promise<string[]> => {
    const userId = await currentUserId();
    const workspaceId = getCurrentWorkspaceId();
    if (!userId || !workspaceId) return [];
    const pref = await db.myIssuesViewPreference.findUnique({
      where: { userId_workspaceId_view: { userId, workspaceId, view } },
      select: { hiddenFields: true },
    });
    return pref?.hiddenFields ?? [];
  },
);

/** How a view shows its groups: which ones are hidden, and whether empty ones hide themselves (BARY-47). */
export interface ViewGroupPreference {
  hiddenGroups: string[];
  hideEmptyGroups: boolean;
  /** Sub-issues as cards of their own — only the board reads it. */
  showSubIssues: boolean;
  /** Own order of the groups (BARY-165), `group-order.ts` entries. */
  groupOrder: string[];
  /** Swimlanes without an issue hide themselves (BARY-173). */
  hideEmptyLanes: boolean;
  /** Lanes this person folded, "<laneKey>:<laneId>" (BARY-173). */
  collapsedLanes: string[];
  /** The list's columns in order (BARY-175); empty: the default. */
  columns: string[];
}

const NO_GROUP_PREFERENCE: ViewGroupPreference = {
  hiddenGroups: [],
  hideEmptyGroups: false,
  showSubIssues: false,
  groupOrder: [],
  hideEmptyLanes: false,
  collapsedLanes: [],
  columns: [],
};

/**
 * What a view starts with when its owner never changed anything in it:
 * nothing hidden, and sub-issues as their own account-wide default says.
 * Once a view has a row of its own, that row decides.
 */
async function groupDefaults(userId: string): Promise<ViewGroupPreference> {
  const row = await db.userPreferences.findUnique({
    where: { userId },
    select: { defaultShowSubIssues: true },
  });
  return {
    ...NO_GROUP_PREFERENCE,
    showSubIssues: row?.defaultShowSubIssues ?? false,
  };
}

/** A project's board or list, as this person has set up its groups. */
export const getIssueViewGroups = cache(
  async (
    projectId: string,
    view: "board" | "list",
  ): Promise<ViewGroupPreference> => {
    const userId = await currentUserId();
    if (!userId) return NO_GROUP_PREFERENCE;
    const pref = await db.issueViewPreference.findUnique({
      where: { userId_projectId_view: { userId, projectId, view } },
      select: {
        hiddenGroups: true,
        hideEmptyGroups: true,
        showSubIssues: true,
        groupOrder: true,
        hideEmptyLanes: true,
        collapsedLanes: true,
        columns: true,
      },
    });
    return pref ?? (await groupDefaults(userId));
  },
);

/** Same for the cross-project "my issues" board or list. */
export const getMyIssuesViewGroups = cache(
  async (view: "board" | "list"): Promise<ViewGroupPreference> => {
    const userId = await currentUserId();
    const workspaceId = getCurrentWorkspaceId();
    if (!userId || !workspaceId) return NO_GROUP_PREFERENCE;
    const pref = await db.myIssuesViewPreference.findUnique({
      where: { userId_workspaceId_view: { userId, workspaceId, view } },
      select: {
        hiddenGroups: true,
        hideEmptyGroups: true,
        showSubIssues: true,
        groupOrder: true,
        hideEmptyLanes: true,
        collapsedLanes: true,
        columns: true,
      },
    });
    return pref ?? (await groupDefaults(userId));
  },
);
