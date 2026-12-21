"use client";

import { Icon } from "@iconify/react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type ReactNode, useOptimistic, useState, useTransition } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { Switch } from "@/components/ui/atoms/Switch/Switch";
import { useConfirm } from "@/components/ui/layout/ConfirmDialog/ConfirmDialog";
import { PageHeader } from "@/components/ui/layout/PageHeader/PageHeader";
import { Table, type TableColumn } from "@/components/ui/layout/Table/Table";
import {
  type TableDrop,
  useTableDnd,
} from "@/components/ui/layout/Table/useTableDnd";
import { TypeIcon } from "@/features/issues/fields/IssueIcons/IssueIcons";
import {
  deleteIssueType,
  deletePriority,
  deleteStatus,
  reorderIssueTypes,
  reorderPriorities,
  reorderStatuses,
  setWorkflowValueHidden,
} from "@/features/workflow/actions";
import type {
  WorkflowPriorityRow,
  WorkflowResult,
  WorkflowSettingsView,
  WorkflowStatusRow,
  WorkflowTypeRow,
} from "@/features/workflow/types";
import { useWorkflowModals } from "@/features/workflow/useWorkflowModals";
import { STATUS_CATEGORIES, type StatusCategory } from "@/lib/status-category";
import {
  isNoPriority,
  priorityIcon,
  STATUS_CATEGORY_ICONS,
  statusIcon,
} from "@/lib/workflow-values";
import styles from "./workflowSettings.module.scss";

interface Props extends WorkflowSettingsView {
  workspaceId: string;
  /** Which of the three settings pages this is. */
  kind: "status" | "priority" | "type";
  /** A project's settings (BARY-283): the workspace's values can be
   *  switched off here, the project's own are edited. */
  projectId?: string;
}

/** Insert `row` at `index` of `list` (which doesn't contain it). */
function insertAt<T>(list: T[], index: number, row: T): T[] {
  return [...list.slice(0, index), row, ...list.slice(index)];
}

/**
 * One of the workspace's settings pages for statuses, priorities or issue
 * types (BARY-282), laid out like the labels page: create, edit, reorder by
 * dragging, delete. A value issues still use is deleted by moving them to
 * another first.
 *
 * The order is optimistic: a drop shows at once, the server writes it, and
 * the refreshed page takes over.
 */
export function WorkflowSettings({
  workspaceId,
  kind,
  projectId,
  statuses,
  priorities,
  types,
}: Props) {
  const t = useTranslations("workflow");
  const tActions = useTranslations("actions");
  const router = useRouter();
  const confirm = useConfirm();
  const modals = useWorkflowModals(workspaceId, projectId);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");

  const [shownStatuses, setShownStatuses] = useOptimistic(statuses);
  const [shownPriorities, setShownPriorities] = useOptimistic(priorities);
  const [shownTypes, setShownTypes] = useOptimistic(types);

  /** A value this page edits: in a project, the project's own. */
  const isOwn = (row: { projectId: string | null }) =>
    row.projectId === (projectId ?? null);
  /** What issues here can get, so what a deleted value's issues can move to. */
  const targetsFor = <T extends { id: string; name: string; hidden: boolean }>(
    rows: T[],
    row: T,
    value: (r: T) => string,
  ) =>
    rows
      .filter((r) => r.id !== row.id && !r.hidden)
      .map((r) => ({ value: value(r), label: r.name }));

  const done = () => {
    setError("");
    router.refresh();
  };

  /** Run an action; its refusal shows above the lists. */
  const run = (optimistic: () => void, task: () => Promise<WorkflowResult>) =>
    startTransition(async () => {
      optimistic();
      try {
        const result = await task();
        if ("error" in result) setError(t(`errors.${result.error}`));
        else setError("");
      } catch {
        // A lost permission or a failed write: say so and show what the
        // server has now, instead of the optimistic order.
        setError(t("errors.failed"));
      }
      router.refresh();
    });

  // ── Deleting ──────────────────────────────────────────────────────────────

  const remove = async (
    row: { name: string; issueCount: number },
    targets: { value: string; label: string }[],
    action: (target?: string) => Promise<WorkflowResult>,
  ) => {
    if (row.issueCount > 0) {
      modals.openDelete({
        name: row.name,
        issueCount: row.issueCount,
        targets,
        remove: action,
        onDone: done,
      });
      return;
    }
    const ok = await confirm({
      title: t("deleteTitle", { name: row.name }),
      description: t("deleteUnused"),
      confirmLabel: tActions("delete"),
      cancelLabel: tActions("cancel"),
      danger: true,
    });
    if (ok)
      run(
        () => {},
        () => action(),
      );
  };

  // ── Cells shared by the three tables ──────────────────────────────────────

  const nameCell = (
    icon: ReactNode,
    name: string,
    sub: string,
    row?: { projectId: string | null; hidden: boolean },
  ) => (
    <div className={styles.name} data-hidden={row?.hidden || undefined}>
      {icon}
      <span className={styles.nameText}>{name}</span>
      <span className={styles.key}>{sub}</span>
      {projectId && row && !row.projectId && (
        <span className={styles.badgeMuted}>{t("badgeWorkspace")}</span>
      )}
    </div>
  );

  /** In a project: whether it offers a workspace value. */
  const offerSwitch = (
    valueKind: "status" | "priority" | "type",
    row: { id: string; name: string; hidden: boolean },
  ) =>
    projectId ? (
      <div className={styles.rowActions}>
        <Switch
          checked={!row.hidden}
          labelHidden
          label={t("useInProject", { name: row.name })}
          disabled={isPending}
          onChange={(on) =>
            run(
              () => {},
              () => setWorkflowValueHidden(valueKind, row.id, projectId, !on),
            )
          }
        />
      </div>
    ) : null;

  const usageCell = (count: number) =>
    count === 0 ? (
      <span className={styles.unused}>{t("unused")}</span>
    ) : (
      <span className={styles.muted}>{t("usage", { count })}</span>
    );

  const actionsCell = (
    name: string,
    edit: () => void,
    del: (() => void) | null,
  ) => (
    <div className={styles.rowActions}>
      <Button
        variant="ghost"
        size="sm"
        icon={<Icon icon="lucide:pencil" width={15} />}
        title={tActions("edit")}
        aria-label={`${tActions("edit")}: ${name}`}
        disabled={isPending}
        onClick={edit}
      />
      {del && (
        <Button
          variant="ghost"
          size="sm"
          icon={<Icon icon="lucide:trash-2" width={15} />}
          title={tActions("delete")}
          aria-label={`${tActions("delete")}: ${name}`}
          disabled={isPending}
          onClick={del}
        />
      )}
    </div>
  );

  const newButton = (label: string, onClick: () => void) => (
    <Button
      variant="primary"
      icon={<Icon icon="lucide:plus" width={15} />}
      onClick={onClick}
    >
      {label}
    </Button>
  );

  // ── Statuses ──────────────────────────────────────────────────────────────

  const statusGroups = STATUS_CATEGORIES.map((category) => ({
    id: category,
    label: t(`categories.${category}`),
    header: (
      <span className={styles.groupHeader}>
        <Icon icon={STATUS_CATEGORY_ICONS[category]} width={14} />
        {t(`categories.${category}`)}
        <span className={styles.groupHint}>
          {t(`categoryHints.${category}`)}
        </span>
      </span>
    ),
    rows: shownStatuses.filter((s) => s.category === category),
  }));

  const dropStatus = ({
    row,
    groupId,
    index,
  }: TableDrop<WorkflowStatusRow>) => {
    const category = groupId as StatusCategory;
    const groups = statusGroups.map((g) => {
      const rows = g.rows.filter((r) => r.id !== row.id);
      return g.id === category
        ? insertAt(rows, index, { ...row, category })
        : rows;
    });
    const order = groups.flat();
    run(
      () => setShownStatuses(order),
      () =>
        reorderStatuses(
          workspaceId,
          order.filter(isOwn).map((s) => ({ id: s.id, category: s.category })),
          projectId,
        ),
    );
  };

  const statusDnd = useTableDnd<WorkflowStatusRow>({
    groups: statusGroups,
    getRowKey: (row) => row.id,
    // One reorder at a time: the next drop builds on the saved order.
    canDrag: (row) => !isPending && isOwn(row),
    rowLabel: (row) => t("reorder", { name: row.name }),
    onDrop: dropStatus,
  });

  const statusColumns: TableColumn<WorkflowStatusRow>[] = [
    {
      id: "name",
      header: t("colName"),
      width: "minmax(0, 1fr)",
      cell: (row) =>
        nameCell(
          <Icon
            icon={statusIcon(row)}
            width={16}
            color={row.color}
            className={styles.icon}
          />,
          row.name,
          row.key,
          row,
        ),
    },
    {
      id: "badges",
      width: "max-content",
      cell: (row) => (
        <span className={styles.badges}>
          {row.isDefault && (
            <span className={styles.badge} title={t("badgeDefaultHint")}>
              {t("badgeDefault")}
            </span>
          )}
          {!row.isColumn && (
            <span className={styles.badgeMuted}>{t("badgeHidden")}</span>
          )}
        </span>
      ),
    },
    {
      id: "usage",
      header: t("colUsage"),
      width: "minmax(100px, max-content)",
      cell: (row) => usageCell(row.issueCount),
    },
    {
      id: "actions",
      width: "88px",
      align: "end",
      cell: (row) =>
        !isOwn(row)
          ? offerSwitch("status", row)
          : actionsCell(
              row.name,
              () => modals.openValue({ kind: "status", row, onDone: done }),
              () =>
                remove(
                  row,
                  targetsFor(shownStatuses, row, (s) => s.key),
                  (target) => deleteStatus(row.id, target),
                ),
            ),
    },
  ];

  // ── Priorities ────────────────────────────────────────────────────────────

  const dropPriority = ({ row, index }: TableDrop<WorkflowPriorityRow>) => {
    const rest = shownPriorities.filter((p) => p.id !== row.id);
    // "No priority" stays first, whatever lands above it.
    const placed = insertAt(rest, Math.max(index, 1), row);
    // In a project, only its own priorities trade levels among themselves.
    const order = projectId
      ? placed
      : placed.map((p, i) => ({ ...p, level: i }));
    run(
      () => setShownPriorities(order),
      () =>
        reorderPriorities(
          workspaceId,
          placed
            .filter((p) => isOwn(p) && !isNoPriority(p.level))
            .map((p) => p.id),
          projectId,
        ),
    );
  };

  const priorityDnd = useTableDnd<WorkflowPriorityRow>({
    rows: shownPriorities,
    getRowKey: (row) => row.id,
    canDrag: (row) => !isPending && isOwn(row) && !isNoPriority(row.level),
    rowLabel: (row) => t("reorder", { name: row.name }),
    onDrop: dropPriority,
  });

  const priorityList = shownPriorities.map((p) => ({
    id: p.level,
    urgent: p.urgent,
    icon: p.icon,
  }));

  const priorityColumns: TableColumn<WorkflowPriorityRow>[] = [
    {
      id: "name",
      header: t("colName"),
      width: "minmax(0, 1fr)",
      cell: (row) =>
        nameCell(
          <Icon
            icon={priorityIcon(row.level, priorityList)}
            width={16}
            color={row.color}
            className={styles.icon}
          />,
          row.name,
          row.key,
          row,
        ),
    },
    {
      id: "badges",
      width: "max-content",
      cell: (row) => (
        <span className={styles.badges}>
          {row.urgent && (
            <span className={styles.badgeUrgent}>{t("badgeUrgent")}</span>
          )}
          {isNoPriority(row.level) && (
            <span className={styles.badgeMuted} title={t("badgeNoneHint")}>
              {t("badgeNone")}
            </span>
          )}
        </span>
      ),
    },
    {
      id: "usage",
      header: t("colUsage"),
      width: "minmax(100px, max-content)",
      cell: (row) => usageCell(row.issueCount),
    },
    {
      id: "actions",
      width: "88px",
      align: "end",
      cell: (row) =>
        !isOwn(row)
          ? isNoPriority(row.level)
            ? null
            : offerSwitch("priority", row)
          : actionsCell(
              row.name,
              () => modals.openValue({ kind: "priority", row, onDone: done }),
              isNoPriority(row.level)
                ? null
                : () =>
                    remove(
                      row,
                      targetsFor(shownPriorities, row, (p) => p.id),
                      (target) => deletePriority(row.id, target),
                    ),
            ),
    },
  ];

  // ── Issue types ───────────────────────────────────────────────────────────

  const dropType = ({ row, index }: TableDrop<WorkflowTypeRow>) => {
    const order = insertAt(
      shownTypes.filter((x) => x.id !== row.id),
      index,
      row,
    );
    run(
      () => setShownTypes(order),
      () =>
        reorderIssueTypes(
          workspaceId,
          order.filter(isOwn).map((x) => x.id),
          projectId,
        ),
    );
  };

  const typeDnd = useTableDnd<WorkflowTypeRow>({
    rows: shownTypes,
    getRowKey: (row) => row.id,
    canDrag: (row) => !isPending && isOwn(row),
    rowLabel: (row) => t("reorder", { name: row.name }),
    onDrop: dropType,
  });

  const typeColumns: TableColumn<WorkflowTypeRow>[] = [
    {
      id: "name",
      header: t("colName"),
      width: "minmax(0, 1fr)",
      cell: (row) =>
        nameCell(
          <TypeIcon
            type={row.key}
            icon={row.icon}
            color={row.color}
            size={16}
          />,
          row.name,
          row.key,
          row,
        ),
    },
    {
      id: "usage",
      header: t("colUsage"),
      width: "minmax(100px, max-content)",
      cell: (row) => usageCell(row.issueCount),
    },
    {
      id: "actions",
      width: "88px",
      align: "end",
      cell: (row) =>
        !isOwn(row)
          ? offerSwitch("type", row)
          : actionsCell(
              row.name,
              () => modals.openValue({ kind: "type", row, onDone: done }),
              shownTypes.filter((x) => !x.hidden).length > 1
                ? () =>
                    remove(
                      row,
                      targetsFor(shownTypes, row, (x) => x.key),
                      (target) => deleteIssueType(row.id, target),
                    )
                : null,
            ),
    },
  ];

  const page = {
    status: {
      title: t("statuses"),
      desc: t("statusesDesc"),
      count: shownStatuses.length,
      action: newButton(t("newStatus"), () =>
        modals.openValue({ kind: "status", onDone: done }),
      ),
      table: (
        <Table
          variant="card"
          label={t("statuses")}
          columns={statusColumns}
          groups={statusGroups}
          getRowKey={(row) => row.id}
          dnd={statusDnd}
        />
      ),
    },
    priority: {
      title: t("priorities"),
      desc: t("prioritiesDesc"),
      count: shownPriorities.length,
      action: newButton(t("newPriority"), () =>
        modals.openValue({ kind: "priority", onDone: done }),
      ),
      table: (
        <Table
          variant="card"
          label={t("priorities")}
          columns={priorityColumns}
          rows={shownPriorities}
          getRowKey={(row) => row.id}
          dnd={priorityDnd}
        />
      ),
    },
    type: {
      title: t("types"),
      desc: t("typesDesc"),
      count: shownTypes.length,
      action: newButton(t("newType"), () =>
        modals.openValue({ kind: "type", onDone: done }),
      ),
      table: (
        <Table
          variant="card"
          label={t("types")}
          columns={typeColumns}
          rows={shownTypes}
          getRowKey={(row) => row.id}
          dnd={typeDnd}
        />
      ),
    },
  }[kind];

  return (
    <>
      <PageHeader
        divider={false}
        title={page.title}
        count={page.count}
        description={page.desc}
        actions={page.action}
      />
      <div className={styles.content}>
        {error && (
          <p className={styles.error} role="alert">
            <Icon icon="lucide:circle-alert" width={14} />
            {error}
          </p>
        )}
        {projectId && <p className={styles.hint}>{t("projectHint")}</p>}
        {page.table}
      </div>
    </>
  );
}
