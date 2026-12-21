import { db } from "@/lib/db";
import {
  accessibleProjectIds,
  currentUserId,
  hasPermission,
} from "@/lib/permissions";
import { type StatusScope, statusKeysInScope } from "@/lib/statuses";
import type { IssueDetail } from "@/types";
import {
  customFieldRef,
  type IssueFilter,
  isCustomFilterField,
  namesArchive,
  narrowProjects,
  rulesIn,
} from "../filters/filter";
import {
  mapFilterValues,
  parseFilterParams,
  slugsByField,
  slugToId,
} from "../filters/filter-url";
import { type FilterContext, toIssueWhere } from "../filters/filter-where";
import { issueAccessFor } from "./issue-detail";
import { mapIssue } from "./mappers";
import { searchIssueIds } from "./search";

/**
 * The topbar's filters, exactly as they appear in the URL: comma-separated,
 * human-readable slugs. Board, list, and "my issues" carry the same ones —
 * only the scope they search within differs.
 */
export interface IssueFilters {
  status?: string;
  priority?: string;
  assignee?: string;
  label?: string;
  /** Only populated in cross-project views (see `getMyIssues`). */
  project?: string;
  q?: string;
  /** Comma-separated exact values, e.g. `1,2,3` — no catalog to translate
   *  through (BARY-4), unlike `priority`/`label`/`assignee`. */
  storyPoints?: string;
  /** Comma-separated buckets: `overdue`, `today`, `week`, `none` (BARY-4).
   *  Matches OR'd together — "overdue or has no due date" is a valid
   *  combination, same as picking several statuses at once. */
  dueDate?: string;
  /** `cf.<fieldKey>`: comma-separated answers of one custom field. */
  [customField: `cf.${string}`]: string | undefined;
}

/**
 * Translates the slugs from the URL into internal ids and builds the filter
 * tree from them (`parseFilterParams`) — the same tree a saved view stores, so
 * the same filter means the same thing everywhere (BARY-162). `toIssueWhere`
 * turns it into a `where`.
 *
 * A project filter only applies in cross-project views, and it can only
 * narrow that scope, never widen it (`narrowProjects`).
 *
 * A slug that matches nothing is dropped — the view then shows everything
 * instead of nothing. That's the rule for every one of these filters, so a
 * stale link doesn't end up on an empty page.
 */
export async function resolveUrlFilter(
  filters: IssueFilters,
  scope: { projectId: string } | { workspaceId: string },
): Promise<IssueFilter> {
  // The whole URL form (BARY-166): `status.not`, `label.empty`, `or`, … —
  // parsed with slugs, then the slugs looked up in one query per kind.
  const parsed = parseFilterParams(filters as Record<string, string>);
  const slugs = slugsByField(parsed);
  // Custom fields by key (BARY-196); their values may be handles too.
  const customKeys = [
    ...new Set(
      parsed.rules
        .flatMap(rulesIn)
        .flatMap((r) =>
          isCustomFilterField(r.field) ? [customFieldRef(r.field)] : [],
        ),
    ),
  ];
  const users = [
    ...(slugs.assignee ?? []),
    ...(slugs.reporter ?? []),
    ...Object.entries(slugs).flatMap(([field, values]) =>
      isCustomFilterField(field) ? (values ?? []) : [],
    ),
  ];
  const inWorkspace = "workspaceId" in scope;

  const [priorityRows, userRows, labelRows, projectRows, fieldRows] =
    await Promise.all([
      slugs.priority?.length
        ? db.priority
            .findMany({
              // The workspace's own priorities (BARY-280); the filter holds
              // the level, which is what `Issue.priority` stores.
              where: {
                key: { in: slugs.priority },
                ...("projectId" in scope
                  ? {
                      workspace: {
                        projects: { some: { id: scope.projectId } },
                      },
                    }
                  : { workspaceId: scope.workspaceId }),
              },
              select: { level: true, key: true },
            })
            .then((rows) => rows.map((r) => ({ id: r.level, key: r.key })))
        : Promise.resolve([]),
      users.length
        ? db.user.findMany({
            where: { handle: { in: users } },
            select: { id: true, handle: true },
          })
        : Promise.resolve([]),
      slugs.label?.length
        ? db.label.findMany({
            where: {
              slug: { in: slugs.label },
              ...("projectId" in scope
                ? { workspace: { projects: { some: { id: scope.projectId } } } }
                : { workspaceId: scope.workspaceId }),
            },
            select: { id: true, slug: true },
          })
        : Promise.resolve([]),
      slugs.project?.length && inWorkspace
        ? db.project.findMany({
            where: {
              slug: { in: slugs.project },
              workspaceId: scope.workspaceId,
            },
            select: { id: true, slug: true },
          })
        : Promise.resolve([]),
      customKeys.length
        ? db.customField.findMany({
            where: {
              key: { in: customKeys },
              ...("projectId" in scope
                ? {
                    workspace: { projects: { some: { id: scope.projectId } } },
                    OR: [{ projectId: null }, { projectId: scope.projectId }],
                  }
                : { workspaceId: scope.workspaceId }),
            },
            select: { id: true, key: true, type: true },
          })
        : Promise.resolve([]),
    ]);

  // A project's own board has nothing to narrow by project — those rules
  // drop out, as `?project=` always did there.
  return mapFilterValues(
    parsed,
    slugToId(
      {
        priorities: priorityRows,
        members: userRows.flatMap((u) =>
          u.handle ? [{ id: u.id, handle: u.handle }] : [],
        ),
        labels: labelRows,
        projects: projectRows,
        customFields: fieldRows,
      },
      { projects: inWorkspace },
    ),
  );
}

/** The live lookups `toIssueWhere` needs: the viewer for `@me`, statuses by
 *  category, full-text search. `@me` is the signed-in person, or `userId`
 *  when someone else's request is answered (the public API, BARY-172).
 *  `scope` says whose statuses a category means — each workspace has its
 *  own (BARY-280). */
export async function filterContext(
  scope: StatusScope,
  userId?: string,
): Promise<FilterContext> {
  return {
    userId: userId ?? (await currentUserId()),
    now: new Date(),
    statusIdsIn: (categories) => statusKeysInScope(scope, categories),
    // Board/list order stays `rank`/`created` regardless (see
    // `getIssuesByProject`): a search filters which rows show up, it
    // doesn't reshuffle a manually-ordered board.
    searchIds: async (q) => [...(await searchIssueIds(q)).keys()],
    customFieldValues: async (fieldId) => {
      const field = await db.customField.findUnique({
        where: { id: fieldId },
        select: {
          type: true,
          dateMode: true,
          values: { select: { issueId: true, value: true } },
        },
      });
      return field
        ? {
            field: { type: field.type, dateMode: field.dateMode },
            rows: field.values,
          }
        : null;
    },
  };
}

/** What a board/list query leaves out beyond the URL filters. */
export interface IssueListOptions {
  /**
   * Sub-issues (`parentId` set) as rows of their own. The board leaves them
   * out unless the person switches them on (`showSubIssues`); the list keeps
   * them.
   */
  subIssues?: boolean;
}

export async function getIssuesByProject(
  projectId: string,
  filters: IssueFilters = {},
  { subIssues = true }: IssueListOptions = {},
): Promise<IssueDetail[]> {
  // The issues are the project's content — without `project.view` they
  // don't exist. This also applies to `blocked`: the role forbids
  // everything, including reading, not just writing.
  if (!(await hasPermission("project.view", { projectId }))) return [];

  const filter = await resolveUrlFilter(filters, { projectId });
  const where = await toIssueWhere(filter, await filterContext({ projectId }));

  const rows = await db.issue.findMany({
    // The scope sits behind the filters: no slug in the URL can override it.
    where: {
      ...where,
      projectId,
      // Archived issues only where the filter asks for them.
      ...(!namesArchive(filter) && { archivedAt: null }),
      ...(!subIssues && { parentId: null }),
    },
    include: {
      comments: {
        orderBy: { created: "asc" },
        include: { reactions: true },
      },
      fieldValues: { select: { fieldId: true, value: true, title: true } },
    },
    orderBy: [{ rank: "asc" }, { created: "asc" }],
  });
  const viewerId = await currentUserId();
  // `issueAccessFor` resolves once per project and is `cache()`d — for all
  // rows of the same project this costs no further database query. Without
  // it, the board and list would show title, status, priority, and
  // assignee as controls that the server would reject anyway
  // (`updateIssue`). No attachments here: the board/list never render the
  // full description, so extra storage calls for every row would be
  // wasted (see `resolveIssueAttachments`).
  return Promise.all(
    rows.map(async (i) => ({
      ...mapIssue(i, viewerId),
      access: await issueAccessFor(i),
      attachments: [],
      // Sub-issues/relations are a detail-view concern (`getIssueById`/
      // `getIssueByRef`) — the board/list never show them, so no extra
      // queries are wasted resolving them for every row.
      parent: null,
      children: [],
      siblings: [],
      statusEvents: [],
      relations: [],
      activity: [],
    })),
  );
}

// Even "my issues" stays bound to the project: someone removed from a
// project no longer sees the issue just because their name is on it.
export async function getMyIssues(
  userId: string,
  workspaceId: string,
  filters: IssueFilters = {},
  options: IssueListOptions = {},
): Promise<IssueDetail[]> {
  return getWorkspaceIssues(userId, workspaceId, filters, {
    ...options,
    assignedTo: userId,
  });
}

/**
 * The issues of every project in a workspace the user may see — the
 * workspace's board and list and its cross-project views (V8). With
 * `assignedTo`, only that person's ("my issues" before V8).
 */
export async function getWorkspaceIssues(
  userId: string,
  workspaceId: string,
  filters: IssueFilters = {},
  {
    subIssues = true,
    assignedTo,
    reportedBy,
  }: IssueListOptions & { assignedTo?: string; reportedBy?: string } = {},
): Promise<IssueDetail[]> {
  const visible = await accessibleProjectIds(userId, workspaceId);
  if (visible.size === 0) return [];

  const filter = await resolveUrlFilter(filters, { workspaceId });
  // The project filter narrows down within the visible projects, never
  // beyond them: a project id in the URL doesn't open anything that would
  // otherwise be closed. Nothing left means nothing to ask for.
  const scoped = narrowProjects(filter, visible);
  if (scoped.length === 0) return [];

  const where = await toIssueWhere(
    filter,
    await filterContext({ workspaceId }),
  );

  const rows = await db.issue.findMany({
    // Scope (and a fixed assignee) sit behind the filters — an
    // `?assignee=` in the address can't turn "my" tasks into someone
    // else's, a `?project=` can't reach past the visible projects.
    where: {
      ...where,
      ...(assignedTo && { assigneeId: assignedTo }),
      ...(reportedBy && { reporterId: reportedBy }),
      projectId: { in: scoped },
      ...(!namesArchive(filter) && { archivedAt: null }),
      ...(!subIssues && { parentId: null }),
    },
    include: {
      comments: {
        orderBy: { created: "asc" },
        include: { reactions: true },
      },
      fieldValues: { select: { fieldId: true, value: true, title: true } },
    },
    // Same as within a project: by rank, so a dragged row stays where it
    // was dropped.
    orderBy: [{ rank: "asc" }, { created: "asc" }],
  });
  // Across multiple projects, `issueAccessFor` resolves once per project
  // that occurs (`cache()`), not per row. No attachments — see
  // `getIssuesByProject`.
  return Promise.all(
    rows.map(async (i) => ({
      ...mapIssue(i, userId),
      access: await issueAccessFor(i),
      attachments: [],
      // Sub-issues/relations are a detail-view concern (`getIssueById`/
      // `getIssueByRef`) — the board/list never show them, so no extra
      // queries are wasted resolving them for every row.
      parent: null,
      children: [],
      siblings: [],
      statusEvents: [],
      relations: [],
      activity: [],
    })),
  );
}
