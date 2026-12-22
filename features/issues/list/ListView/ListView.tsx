"use client";

import { Icon } from "@iconify/react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  useEffect,
  useOptimistic,
  useRef,
  useState,
  useTransition,
} from "react";
import { EmptyState } from "@/components/ui/atoms/EmptyState/EmptyState";
import {
  Table,
  type TableColumn,
  type TableGroup,
} from "@/components/ui/layout/Table/Table";
import {
  type TableDndAnnouncement,
  useTableDnd,
} from "@/components/ui/layout/Table/useTableDnd";
import type { TableSort } from "@/components/ui/layout/Table/useTableSort";
import { updateBehavior } from "@/features/account/actions";
import { FieldChips } from "@/features/custom-fields/components/FieldChips/FieldChips";
import { rankBetween } from "@/features/issues/board/rank";
import { reorderIssue, updateIssue } from "@/features/issues/data/actions";
import { IssuePeek } from "@/features/issues/detail/IssuePeek/IssuePeek";
import { AssigneePicker } from "@/features/issues/editor/AssigneePicker/AssigneePicker";
import { IssueTitleField } from "@/features/issues/editor/IssueTitleField/IssueTitleField";
import {
  ESTIMATE_UNIT_ABBR,
  formatEstimateValue,
} from "@/features/issues/fields/estimate";
import {
  CARD_ROW_COLUMNS,
  COLUMN_FIELD,
  COLUMN_SORT,
  columnOfSort,
  FIXED_LIST_COLUMNS,
  LIST_COLUMNS,
  type ListColumn,
  listColumns,
  SUMMED_LIST_COLUMNS,
  UNSIZED_LIST_COLUMNS,
} from "@/features/issues/list/list-columns";
import { setListColumnsControl } from "@/features/issues/list/list-columns-control";
import {
  switchIssuePanel,
  useIssueOpen,
} from "@/features/issues/navigation/issue-links";
import type { IssueComposerData, IssuePatch } from "@/features/issues/types";
import {
  type GroupKey,
  groupDefs,
  groupField,
  groupIdOf,
  groupIdsOf,
  groupMovePatch,
  isCustomGroupKey,
  resolveGroupKey,
  visibleGroups,
  withMovePatch,
} from "@/features/issues/views/group";
import { orderGroups } from "@/features/issues/views/group-order";
import { isGroupHidden } from "@/features/issues/views/hidden-groups";
import { type SortKey, sortByKey } from "@/features/issues/views/sort";
import {
  type DetailFieldKey,
  visibleDetailFields,
} from "@/features/projects/detail-fields";
import { useMoveGuard } from "@/features/workflow/useMoveGuard";
import { useHasOpenModal } from "@/lib/context";
import { usePreferences } from "@/lib/preferences/PreferencesContext";
import { useShortcut } from "@/lib/shortcuts/useShortcut";
import { useUI } from "@/lib/ui-store";
import { COMPACT_QUERY, useMediaQuery } from "@/lib/utils/useMediaQuery";
import { patchOffered } from "@/lib/workflow-values";
import type { IssueDetail } from "@/types";
import { ColumnPicker } from "./components/ColumnPicker";
import { ColumnTools } from "./components/ColumnTools";
import {
  CommentsCell,
  CreatedCell,
  DueDateCell,
  EstimateCell,
  LabelsCell,
  PriorityCell,
  ProjectCell,
  ReporterCell,
  StatusCell,
  StoryPointsCell,
  TypeCell,
  UpdatedCell,
} from "./components/IssueCells";
import { IssueRowLink } from "./components/IssueRowLink";
import { ListGroupHeader } from "./components/ListGroupHeader";
import styles from "./listView.module.scss";

interface ListViewProps {
  issues: IssueDetail[];
  /**
   * The project a new task is created in. Without one — for instance for
   * "my issues" spanning all projects — the "+" in the group header is
   * left out, and instead a column per row states which project it comes
   * from.
   */
  projectId?: string;
  /**
   * One bundle for everything: the cells use it to resolve project,
   * assignee, labels, types, status, and priorities; the group headers feed
   * their composer from it. The same prop as on the board.
   */
  composer: IssueComposerData;
  /** This person's hidden row fields for this list (BARY-33). */
  hiddenCardFields: string[];
  /** How each group orders its rows — "manual" is drag-and-drop (BARY-34). */
  sortKey: SortKey;
  /** What the groups are: statuses by default, or another field (BARY-35). */
  groupKey: GroupKey;
  /** Groups this person hid, as `hidden-groups.ts` entries (BARY-47). */
  hiddenGroups: string[];
  /** Groups without an issue hide themselves (BARY-47). */
  hideEmptyGroups: boolean;
  /** Own order of the groups, `group-order.ts` entries (BARY-165). */
  groupOrder?: string[];
  /** What's shown instead of the empty table. Default: "No tasks". */
  emptyTitle?: string;
  /** The list's own columns in order (BARY-175); empty: the default. */
  columns?: string[];
  /** Fields hidden on the board — a list without columns of its own leaves
   *  them out too, so both start out showing the same. */
  boardHiddenFields?: string[];
  /** Stores a new column choice or order — the person's own list. */
  onColumnsChange?: (columns: string[]) => void;
  /** A saved view's columns live in its address (`?cols=`), like the rest
   *  of its display — changing them makes it unsaved. */
  columnsInUrl?: boolean;
  /** The order turned round (`?dir=desc`, a header's second click). */
  sortReversed?: boolean;
}

/** Columns as narrow as their content — no `max-content` track. */
const NARROW_LIST_COLUMNS: readonly ListColumn[] = [
  "priority",
  "identifier",
  "status",
  "type",
  "assignee",
];

/** Columns aligned to the end: values to compare down a column. */
const END_LIST_COLUMNS: readonly ListColumn[] = [
  "labels",
  "comments",
  "assignee",
  "storyPoints",
  "estimate",
  "dueDate",
  "created",
  "updated",
  "reporter",
];

/**
 * A row of a list grouped by a multi-choice field is a copy of the issue
 * for one of its groups. These two properties tell the copies apart and say
 * which group a copy sits in.
 */
const ROW_KEY = "__rowKey";
const ROW_GROUP = "__rowGroup";

function rowKeyOf(issue: IssueDetail): string {
  return (issue as unknown as Record<string, string>)[ROW_KEY] ?? issue.id;
}

function rowGroupOf(issue: IssueDetail): string | undefined {
  return (issue as unknown as Record<string, string>)[ROW_GROUP];
}

/** The change as `useOptimistic` applies it: a custom value is the full map. */
function optimisticMove(
  issue: IssueDetail,
  patch: IssuePatch,
  rank: number,
): { id: string } & Partial<IssueDetail> {
  const base = patch.fieldValues
    ? { fieldValues: withMovePatch(issue, patch).fieldValues }
    : (patch as Partial<IssueDetail>);
  return { id: issue.id, ...base, rank };
}

/**
 * Issues as a table, grouped by status. A row opens the issue, the pickers
 * in priority, status, and assignee change it directly from the list.
 * Dragging reorders — within a group and across its boundary, which
 * changes the status. Same rank calculation as on the board.
 */
export function ListView({
  issues,
  projectId,
  composer,
  hiddenCardFields,
  sortKey,
  groupKey: requestedGroupKey,
  hiddenGroups,
  hideEmptyGroups,
  groupOrder = [],
  emptyTitle,
  columns: storedColumns = [],
  boardHiddenFields = hiddenCardFields,
  onColumnsChange,
  columnsInUrl = false,
  sortReversed = false,
}: ListViewProps) {
  const { projects, members, labels, statuses, priorities, issueTypes } =
    composer;
  // A grouping by a custom field that has since gone is a status list.
  const groupKey = resolveGroupKey(requestedGroupKey, composer.customFields);
  const groupFieldDef = groupField(groupKey, composer.customFields);
  const t = useTranslations();
  const router = useRouter();
  const moveGuard = useMoveGuard();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const issueOpen = useIssueOpen(composer.workspaceId);
  const [, startTransition] = useTransition();
  // Collapsed groups are purely a view concern — nothing the URL or the
  // server would need to know about.
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  // Which row is currently editing its title. The list holds this, not the
  // cell: the table needs to know that this one row can't be dragged for
  // the duration.
  const [editing, setEditing] = useState<string | null>(null);

  // Whatever just changed shows up immediately; the server catches up
  // afterward. Without this, the row would jump back to its old place for
  // the duration of the action — or show its old title again.
  const [shown, applyPatch] = useOptimistic(
    issues,
    (state, patch: { id: string } & Partial<IssueDetail>) =>
      state.map((issue) =>
        issue.id === patch.id ? { ...issue, ...patch } : issue,
      ),
  );

  const saveTitle = (issue: IssueDetail, title: string) =>
    startTransition(async () => {
      applyPatch({ id: issue.id, title });
      await updateIssue(issue.id, { title });
      router.refresh();
    });

  const toggleGroup = (id: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const identifier = (issue: IssueDetail) =>
    `${projects.find((p) => p.id === issue.project)?.prefix ?? "?"}-${issue.key}`;

  // Per row, not once for the whole table — a cross-project list ("my
  // issues") can mix projects with different field visibility.
  const isFieldVisible = (issue: IssueDetail, key: DetailFieldKey) => {
    const project = projects.find((p) => p.id === issue.project);
    // This person's own choice is the columns (BARY-175) — what's left is
    // whether the project uses the field at all.
    return visibleDetailFields(project?.hiddenDetailFields ?? []).has(key);
  };

  // The open issue is stored as an identifier in the URL — the detail view
  // uses the same source, so the matching row highlights itself without
  // its own state.
  const openIssue = issueOpen.openIssue;

  // Always-shown groups (workflow statuses, priorities, …) exist even when
  // empty, so the "+" in the header stays reachable. All others only if
  // issues are in them.
  const defs = groupDefs(
    groupKey,
    {
      statuses,
      priorities,
      issueTypes,
      members,
      projects,
      customFields: composer.customFields,
      projectId,
    },
    {
      unassigned: t("fields.unassigned"),
      noStoryPoints: t("fields.noStoryPoints"),
      noValue: t("customFields.noValue"),
    },
    shown,
  );
  const allGroups = visibleGroups(orderGroups(defs, groupOrder), shown);
  // Groups hidden in the display settings — one by one, or every empty one
  // (BARY-47) — leave the table altogether: no rows, no drop
  // target, no "Move to…" entry — the issues in them stay as they are.
  const shownDefs = allGroups.filter(
    (g) =>
      !isGroupHidden(hiddenGroups, g, "list") &&
      !(
        hideEmptyGroups &&
        !shown.some((issue) => groupIdsOf(issue, groupKey).includes(g.id))
      ),
  );
  const groups: TableGroup<IssueDetail>[] = shownDefs.map((group) => {
    // By rank, not by creation date — otherwise the row would end up
    // somewhere other than where it was dropped after a drag.
    const rows = sortByKey(
      // An issue with several values of a multi-choice field is in each of
      // their groups. Each appearance is its own row object with its own key
      // and remembers which group it sits in — a drag or "Move to…" needs to
      // know which value it leaves.
      shown
        .filter((issue) => groupIdsOf(issue, groupKey).includes(group.id))
        .map((issue) =>
          isCustomGroupKey(groupKey)
            ? {
                ...issue,
                [ROW_KEY]: `${group.id}:${issue.id}`,
                [ROW_GROUP]: group.id,
              }
            : issue,
        ),
      sortKey,
      { statuses, issueTypes, members },
      sortReversed,
    );
    return {
      id: group.id,
      label: group.label,
      collapsed: collapsed.has(group.id),
      header: (
        <ListGroupHeader
          group={group}
          count={rows.length}
          projectId={projectId}
          composer={composer}
          collapsed={collapsed.has(group.id)}
          onToggle={() => toggleGroup(group.id)}
        />
      ),
      rows,
    };
  });

  // The keyboard cursor — which row j/k/arrows would move next, independent
  // of `openIssue` (the one actually shown in the panel). Flattened across
  // groups in display order, skipping collapsed ones: up/down moves through
  // the list exactly as it's drawn, not the underlying grouping.
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const flatRows = groups.flatMap((g) => (g.collapsed ? [] : g.rows));
  const containerRef = useRef<HTMLDivElement>(null);
  const hasOpenModal = useHasOpenModal();
  // A phone or tablet shows the rows as cards and only reads them: a tap
  // opens the issue, a long press the quick actions; nothing is edited in
  // place or dragged (`listView.module.scss`).
  const isCompact = useMediaQuery(COMPACT_QUERY);
  const { toast } = useUI();

  const focusRow = (issue: IssueDetail) => {
    setFocusedId(issue.id);
    requestAnimationFrame(() => {
      containerRef.current
        ?.querySelector(`[data-row-key="${CSS.escape(issue.id)}"]`)
        ?.scrollIntoView({ block: "nearest" });
    });
  };

  const moveFocus = (delta: number) => {
    // Without a cursor of its own yet, continue from whatever's already
    // open (e.g. opened by a click) rather than jumping back to the first
    // row — "further" should mean further from there.
    const targetId =
      focusedId ??
      (openIssue
        ? (flatRows.find((r) => identifier(r) === openIssue)?.id ?? null)
        : null);
    const index = flatRows.findIndex((row) => row.id === targetId);
    if (index === -1) {
      if (flatRows.length > 0) focusRow(flatRows[0]);
      return;
    }
    const next = index + delta;
    if (next >= 0 && next < flatRows.length) focusRow(flatRows[next]);
  };

  const openFocused = () => {
    const row = flatRows.find((r) => r.id === focusedId);
    if (row) issueOpen.open(identifier(row));
  };

  // Once an issue is open, its topbar owns sequential navigation.
  const noPanelOpen = !hasOpenModal && !openIssue;
  useShortcut("down", () => moveFocus(1), { enabled: noPanelOpen });
  useShortcut("j", () => moveFocus(1), { enabled: noPanelOpen });
  useShortcut("up", () => moveFocus(-1), { enabled: noPanelOpen });
  useShortcut("k", () => moveFocus(-1), { enabled: noPanelOpen });
  // Disabled once a panel is open, same as up/down above — otherwise
  // Enter on a field inside it (a picker button, the description preview)
  // would also fire this: `openPanel` toggle-closes on the issue that's
  // already open, so the panel would vanish under you mid-edit.
  useShortcut("enter", openFocused, { enabled: noPanelOpen && !!focusedId });
  useShortcut("o", openFocused, { enabled: noPanelOpen && !!focusedId });

  /** "Move to…" from the quick-action sheet: the end of the target group. */
  const moveRow = (issue: IssueDetail, groupId: string) => {
    if (groupIdsOf(issue, groupKey).includes(groupId)) return;
    const target = groups.find((g) => g.id === groupId);
    if (!target) return;
    const rows = target.rows.filter((r) => r.id !== issue.id);
    const rank = rankBetween(rows[rows.length - 1] ?? null, null);
    const patch = groupMovePatch(
      issue,
      groupKey,
      rowGroupOf(issue) ?? null,
      groupId,
      groupFieldDef,
    );
    if (!patchOffered(issue, patch, { statuses, issueTypes, priorities }))
      return;
    void writeMove(issue, patch, rank).then((moved) => {
      if (moved) toast(t("issues.movedTo", { group: target.label ?? "" }));
    });
  };

  /**
   * Writes a move into another group. The workflow rules (BARY-285) come
   * first: a locked status stops it with a toast, one that needs fields asks
   * for them and sends them with the status.
   */
  const writeMove = async (
    issue: IssueDetail,
    patch: IssuePatch,
    rank: number,
  ): Promise<boolean> => {
    const extra =
      patch.status !== undefined && patch.status !== issue.status
        ? await moveGuard.guard(
            { ...issue, ...patch, status: issue.status },
            patch.status,
            {
              members,
              labels,
              names: Object.fromEntries(statuses.map((s) => [s.id, s.name])),
            },
          )
        : {};
    if (!extra) return false;
    startTransition(async () => {
      applyPatch(optimisticMove(issue, { ...extra, ...patch }, rank));
      // With the status in one write: a refused move leaves no field behind.
      if (Object.keys(extra).length > 0 && patch.status !== undefined)
        await updateIssue(issue.id, { ...extra, status: patch.status });
      await reorderIssue(issue.id, patch.status ?? issue.status, rank);
      if (groupKey !== "status") await updateIssue(issue.id, patch);
      router.refresh();
    });
    return true;
  };

  // ── Columns (BARY-175): chosen, ordered and sized by the person ──
  const [ownColumns, setOwnColumns] = useState(storedColumns);
  const storedKey = storedColumns.join(",");
  // biome-ignore lint/correctness/useExhaustiveDependencies: resync on a new stored list only
  useEffect(() => setOwnColumns(storedColumns), [storedKey]);
  // A field the project turned off has no column — across projects, only
  // one every project turned off.
  const scopeProjects = projectId
    ? projects.filter((p) => p.id === projectId)
    : projects;
  const offField = (id: ListColumn) => {
    const field = COLUMN_FIELD[id];
    return (
      field !== undefined &&
      scopeProjects.length > 0 &&
      scopeProjects.every(
        (p) => !visibleDetailFields(p.hiddenDetailFields ?? []).has(field),
      )
    );
  };
  const available = (id: ListColumn) =>
    // Within one project every row would name the same one.
    (id !== "project" || projectId === undefined) && !offField(id);
  const chosen = listColumns(ownColumns, boardHiddenFields).filter(available);
  const saveColumns = (next: ListColumn[]) => {
    setOwnColumns(next);
    if (columnsInUrl) {
      const params = new URLSearchParams(searchParams.toString());
      params.set("cols", next.join(","));
      router.push(`${pathname}?${params.toString()}`, { scroll: false });
    } else onColumnsChange?.(next);
  };

  // The display panel offers the same switches as the "+" (BARY-175).
  const offeredColumns = LIST_COLUMNS.filter(
    (c) => !FIXED_LIST_COLUMNS.includes(c) && available(c),
  );
  const saveRef = useRef(saveColumns);
  saveRef.current = saveColumns;
  const chosenKey = chosen.join(",");
  const offeredKey = offeredColumns.join(",");
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-register on a new choice only
  useEffect(() => {
    // A phone's card rows have no columns to choose.
    setListColumnsControl(
      isCompact
        ? null
        : {
            shown: chosen,
            offered: offeredColumns,
            onChange: (next) => saveRef.current(next),
          },
    );
  }, [chosenKey, offeredKey, isCompact]);
  useEffect(() => () => setListColumnsControl(null), []);

  // A phone or tablet keeps its card rows as they were — the fields the
  // person shows on cards, not the table's own columns — plus the comment
  // count.
  const shownColumns: ListColumn[] = isCompact
    ? (() => {
        return CARD_ROW_COLUMNS.filter(
          (id) => available(id) && !hiddenCardFields.includes(id),
        );
      })()
    : // Grouped by status, every row of a group says the same.
      chosen.filter((id) => id !== "status" || groupKey !== "status");

  // Widths are the person's own, the same in every list; a drag shows at
  // once and is stored on release.
  const { listColumnWidths } = usePreferences();
  const [widths, setWidths] = useState(listColumnWidths);
  const commitWidths = (next: Record<string, number>) => {
    setWidths(next);
    void updateBehavior({ listColumnWidths: next });
  };

  // A column dragged by its header to another place.
  const dragColumn = useRef<ListColumn | null>(null);
  const [dropAt, setDropAt] = useState<{
    column: ListColumn;
    side: "before" | "after";
  } | null>(null);
  const moveColumn = (
    column: ListColumn,
    target: ListColumn,
    side: "before" | "after",
  ) => {
    if (column === target) return;
    const next = chosen.filter((c) => c !== column);
    const at = next.indexOf(target) + (side === "after" ? 1 : 0);
    next.splice(at, 0, column);
    saveColumns(next);
  };

  // Sorting from a header writes the address, like the order picker in the
  // display panel: `?sort=` and, turned round, `?dir=desc`.
  const sortedColumn = columnOfSort(sortKey);
  const setSortFrom = (
    column: ListColumn,
    state: "natural" | "reversed" | "off",
  ) => {
    const params = new URLSearchParams(searchParams.toString());
    const key = COLUMN_SORT[column];
    if (state === "off" || !key) {
      params.set("sort", "manual");
      params.delete("dir");
    } else {
      params.set("sort", key);
      if (state === "reversed") params.set("dir", "desc");
      else params.delete("dir");
    }
    router.push(`${pathname}?${params.toString()}`, { scroll: false });
  };
  const tableSort: TableSort = {
    columnId: sortedColumn,
    direction: sortReversed ? "desc" : "asc",
    toggle: (id) => {
      const column = id as ListColumn;
      if (sortedColumn !== column) setSortFrom(column, "natural");
      else if (!sortReversed) setSortFrom(column, "reversed");
      else setSortFrom(column, "off");
    },
  };

  const cellOf = (id: ListColumn): TableColumn<IssueDetail>["cell"] => {
    switch (id) {
      case "priority":
        return (issue) =>
          isFieldVisible(issue, "priority") ? (
            <PriorityCell issue={issue} priorities={priorities} />
          ) : null;
      case "identifier":
        return (issue) => (
          <span className={styles.identifier}>{identifier(issue)}</span>
        );
      case "project":
        return (issue) => <ProjectCell issue={issue} projects={projects} />;
      case "status":
        return (issue) => (
          <StatusCell
            issue={issue}
            statuses={statuses}
            members={members}
            labels={labels}
          />
        );
      case "type":
        return (issue) => <TypeCell issue={issue} issueTypes={issueTypes} />;
      case "title":
        // The title is its own trigger: click and type. It therefore sits
        // above the row link — the issue is opened via the rest of the row.
        //
        // Without issue.update.any/.own it stays plain text: the server
        // would reject the patch anyway (`updateIssue`), and a button that
        // triggers nothing is just a false invitation.
        return (issue) =>
          editing === issue.id && issue.access.canEdit ? (
            <IssueTitleField
              className={styles.titleEdit}
              value={issue.title}
              onSave={(value) => saveTitle(issue, value)}
              onDone={() => setEditing(null)}
            />
          ) : issue.access.canEdit && !isCompact ? (
            <button
              type="button"
              className={styles.title}
              title={t("actions.editTitle")}
              onClick={() => setEditing(issue.id)}
            >
              {issue.title}
            </button>
          ) : (
            <span className={styles.title} data-readonly>
              {issue.title}
            </span>
          );
      case "labels":
        return (issue) =>
          isFieldVisible(issue, "labels") ? (
            <LabelsCell issue={issue} labels={labels} />
          ) : null;
      case "fields":
        return (issue) => (
          <FieldChips
            issue={issue}
            fields={composer.customFields}
            members={members}
            hidden={hiddenCardFields}
            max={2}
          />
        );
      case "comments":
        return (issue) => <CommentsCell issue={issue} />;
      case "assignee":
        return (issue) => (
          <AssigneePicker
            issue={issue}
            members={members}
            readOnly={isCompact}
          />
        );
      case "storyPoints":
        return (issue) =>
          isFieldVisible(issue, "storyPoints") ? (
            <StoryPointsCell issue={issue} />
          ) : null;
      case "estimate":
        return (issue) =>
          isFieldVisible(issue, "estimateHours") ? (
            <EstimateCell issue={issue} />
          ) : null;
      case "dueDate":
        return (issue) =>
          isFieldVisible(issue, "dueDate") ? (
            <DueDateCell issue={issue} />
          ) : null;
      case "created":
        return (issue) => <CreatedCell issue={issue} />;
      case "updated":
        return (issue) => <UpdatedCell issue={issue} />;
      case "reporter":
        return (issue) => <ReporterCell issue={issue} members={members} />;
    }
  };

  /** Sums under each group and the whole list. */
  const totalOf = (id: ListColumn) => {
    if (id === "storyPoints")
      return (rows: IssueDetail[]) => {
        const points = rows.filter((r) => r.storyPoints !== null);
        return points.length ? (
          <span className={styles.number}>
            {points.reduce((sum, r) => sum + (r.storyPoints ?? 0), 0)}
          </span>
        ) : null;
      };
    if (id === "estimate")
      return (rows: IssueDetail[]) => {
        const hours = rows.filter((r) => r.estimateHours !== null);
        return hours.length ? (
          <span className={styles.number}>
            {formatEstimateValue(
              hours.reduce((sum, r) => sum + (r.estimateHours ?? 0), 0),
            )}{" "}
            {ESTIMATE_UNIT_ABBR.hours}
          </span>
        ) : null;
      };
    return undefined;
  };

  const columns = shownColumns.map((id): TableColumn<IssueDetail> => {
    const label = t(`issues.table.col_${id}`);
    const width = widths[id];
    const sortable = COLUMN_SORT[id] !== undefined;
    const fixed = FIXED_LIST_COLUMNS.includes(id);
    // The title takes what's left; its edge sizes the column after it.
    const after = shownColumns[shownColumns.indexOf(id) + 1];
    const sizes: ListColumn | undefined = UNSIZED_LIST_COLUMNS.includes(id)
      ? after && !UNSIZED_LIST_COLUMNS.includes(after)
        ? after
        : undefined
      : id;
    const sizedWidth = sizes ? widths[sizes] : undefined;
    return {
      id,
      width:
        id === "title"
          ? "minmax(0, 1fr)"
          : width
            ? `${width}px`
            : NARROW_LIST_COLUMNS.includes(id)
              ? undefined
              : "max-content",
      align: END_LIST_COLUMNS.includes(id) ? "end" : undefined,
      cell: cellOf(id),
      ...(SUMMED_LIST_COLUMNS.includes(id) && { total: totalOf(id) }),
      // A phone's card rows have no header row.
      ...(!isCompact && {
        header: <span className={styles.columnLabel}>{label}</span>,
        ...(sortable && { sortValue: () => null }),
        headerExtra: (
          <ColumnTools
            label={label}
            sort={
              sortable
                ? { active: sortedColumn === id, reversed: sortReversed }
                : null
            }
            onSort={(state) => setSortFrom(id, state)}
            onHide={
              fixed
                ? undefined
                : () => saveColumns(chosen.filter((c) => c !== id))
            }
            resize={
              sizes
                ? {
                    width: sizedWidth,
                    next: sizes !== id,
                    // The menu resets this column's own width only.
                    custom: sizes === id && sizedWidth !== undefined,
                    onChange: (w) =>
                      setWidths((cur) => ({ ...cur, [sizes]: w })),
                    onCommit: (w) => commitWidths({ ...widths, [sizes]: w }),
                    onReset: () => {
                      const { [sizes]: _gone, ...rest } = widths;
                      commitWidths(rest);
                    },
                  }
                : undefined
            }
          />
        ),
        headerProps: {
          draggable: true,
          "data-drop": dropAt?.column === id ? dropAt.side : undefined,
          onDragStart: (e: React.DragEvent) => {
            dragColumn.current = id;
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/plain", label);
          },
          onDragOver: (e: React.DragEvent<HTMLTableCellElement>) => {
            if (!dragColumn.current) return;
            e.preventDefault();
            e.stopPropagation();
            const rect = e.currentTarget.getBoundingClientRect();
            const side =
              e.clientX < rect.left + rect.width / 2 ? "before" : "after";
            if (dropAt?.column !== id || dropAt.side !== side)
              setDropAt({ column: id, side });
          },
          onDrop: (e: React.DragEvent) => {
            if (!dragColumn.current) return;
            e.preventDefault();
            e.stopPropagation();
            if (dropAt) moveColumn(dragColumn.current, id, dropAt.side);
            dragColumn.current = null;
            setDropAt(null);
          },
          onDragEnd: () => {
            dragColumn.current = null;
            setDropAt(null);
          },
        } as React.HTMLAttributes<HTMLTableCellElement>,
      }),
    };
  });

  // The "+" at the end of the header row — every column to switch on.
  if (!isCompact)
    columns.push({
      id: "_columns",
      width: "2.5rem",
      align: "end",
      header: (
        <ColumnPicker
          shown={chosen}
          available={available}
          onChange={saveColumns}
        />
      ),
      cell: () => null,
    });

  // What the screen reader hears when reordering via keyboard. The table
  // knows neither language nor status — it only supplies row, group, and
  // position.
  const announce = ({
    row,
    groupId,
    position,
    total,
    phase,
  }: TableDndAnnouncement<IssueDetail>) => {
    const name = `${identifier(row)} ${row.title}`;
    if (phase === "grabbed") return t("a11y.reorderGrabbed", { name });
    if (phase === "cancelled") return t("a11y.reorderCancelled", { name });
    const group = defs.find((d) => d.id === groupId)?.label ?? "";
    return phase === "moved"
      ? t("a11y.reorderMoved", { position, total, group })
      : t("a11y.reorderDropped", { name, position, total, group });
  };

  const dnd = useTableDnd<IssueDetail>({
    groups,
    getRowKey: rowKeyOf,
    // Whoever is currently editing isn't dragged: a draggable row would
    // steal mouse text selection from the field inside it. Not without
    // issue.update.any/.own either — dragging changes the status
    // (`reorderIssue`), which the server rejects without those permissions.
    canDrag: (issue) => issue.id !== editing && issue.access.canEdit,
    rowLabel: (issue) =>
      t("actions.reorder", { name: `${identifier(issue)} ${issue.title}` }),
    announce,
    // A row that ends up in a different group takes on that group's value
    // (its status, priority, …) — the same action as dragging on the board.
    onDrop: ({ row, groupId, fromGroupId, previous, next }) => {
      const rank = rankBetween(previous, next);
      const patch = groupMovePatch(
        row,
        groupKey,
        fromGroupId,
        groupId,
        groupFieldDef,
      );
      if (!patchOffered(row, patch, { statuses, issueTypes, priorities }))
        return;
      void writeMove(row, patch, rank);
    },
  });

  return (
    <div
      className={styles.content}
      ref={containerRef}
      data-project={projectId === undefined ? "" : undefined}
      data-by-status={groupKey === "status" ? "" : undefined}
    >
      <Table
        fill
        variant="card"
        label={t("nav.issues")}
        columns={columns}
        groups={groups}
        getRowKey={rowKeyOf}
        dnd={isCompact ? undefined : dnd}
        sort={isCompact ? undefined : tableSort}
        totals={
          isCompact
            ? undefined
            : {
                labelColumn: "title",
                label: (scope, rows, group) => (
                  <span className={styles.totalLabel}>
                    {scope === "all"
                      ? t("issues.table.total", { count: rows.length })
                      : t("issues.table.totalGroup", {
                          group: group?.label ?? "",
                        })}
                  </span>
                ),
              }
        }
        isRowActive={(issue) => identifier(issue) === openIssue}
        isRowFocused={(issue) => issue.id === focusedId}
        rowOverlay={(issue) => (
          <IssueRowLink
            issue={issue}
            identifier={identifier(issue)}
            linkProps={issueOpen.linkProps(identifier(issue))}
            compact={isCompact}
            members={members}
            moveTargets={shownDefs.filter((d) => !d.unoffered)}
            currentGroupId={rowGroupOf(issue) ?? groupIdOf(issue, groupKey)}
            onMoveTo={(groupId) => moveRow(issue, groupId)}
            onOpen={() => issueOpen.open(identifier(issue))}
            onOpenInNewTab={() => issueOpen.openPageInNewTab(identifier(issue))}
            onEditTitle={() => setEditing(issue.id)}
          />
        )}
        empty={
          <EmptyState
            icon={<Icon icon="lucide:list" width={32} />}
            title={emptyTitle ?? t("empty.noIssues")}
          />
        }
      />
      <IssuePeek
        data={composer}
        issues={
          openIssue
            ? flatRows.map((issue) => ({
                identifier: identifier(issue),
                title: issue.title,
              }))
            : []
        }
        onSwitch={(next) => {
          const issue = flatRows.find((issue) => identifier(issue) === next);
          if (!issue) return;
          switchIssuePanel(next);
          focusRow(issue);
        }}
      />
    </div>
  );
}
