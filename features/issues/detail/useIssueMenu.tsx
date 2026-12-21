"use client";

import { Icon } from "@iconify/react";
import { useFormatter, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { SelectEmpty } from "@/components/ui/atoms/SelectMenu/atoms/SelectAction";
import {
  type ISelectItem,
  SelectMenu,
} from "@/components/ui/atoms/SelectMenu/SelectMenu";
import { useConfirm } from "@/components/ui/layout/ConfirmDialog/ConfirmDialog";
import {
  type CloneOptions,
  cloneIssue,
  moveIssueToProject,
  setIssueArchived,
  setIssueParent,
  setIssueWatching,
} from "@/features/issues/data/actions";
import { CreateIssueModal } from "@/features/issues/editor/CreateIssueModal/CreateIssueModal";
import { useIssueOpen } from "@/features/issues/navigation/issue-links";
import type { IssueComposerData } from "@/features/issues/types";
import type { IssueLayoutControls } from "@/features/issues/widgets/edit/IssueLayoutControls";
import {
  loadIssueLayoutSource,
  saveIssueLayoutTemplate,
} from "@/features/issues/widgets/issue-layout-actions";
import {
  foldAllIssueWidgets,
  revealHiddenIssueWidgets,
  useHiddenWidgetsRevealed,
} from "@/features/issues/widgets/tiles/issueWidgetSignals";
import { useRouter } from "@/i18n/navigation";
import { useModal } from "@/lib/context";
import { issuePath } from "@/lib/nav";
import { markLocalMutation } from "@/lib/realtime/localMutation";
import { isEmptyDoc } from "@/lib/richtext/doc";
import { useUI } from "@/lib/ui-store";
import {
  defaultStatusId,
  moveFallbacks,
  offeredIn,
  type WorkflowValues,
} from "@/lib/workflow-values";
import type { IssueDetail } from "@/types";
import {
  ApplyLayoutMenu,
  CloneIssueDialog,
  MoveIssueDialog,
  type MoveMapping,
  SaveLayoutTemplateDialog,
} from "./components/IssueMenuDialogs";
import { toItems } from "./components/IssueRelations";
import type { IssueCommand } from "./issue-topbar-preferences";
import { issueToMarkdown } from "./issueMarkdown";
import { printIssue } from "./print/IssuePrint";
import { IssuePrintPreview } from "./print/IssuePrintPreview";

/** One entry of the issue's own part of the "More" menu. */
export interface IssueMenuItem extends ISelectItem {
  value: string;
  /** The icon's name, for a button in the topbar. */
  iconName: string;
  /** Leads to a loss (delete): shown in red. */
  danger?: boolean;
  /** Opens a sub-menu instead of running. */
  submenu?: boolean;
}

/** A sub-menu shown in the menu's place; `done` closes the whole menu,
 *  `open` goes one level deeper (a sub-menu of its own). */
export type IssueSubMenu = (
  done: () => void,
  open: (value: string) => void,
) => ReactNode;

/**
 * The issue's own commands, each placed by the person like any topbar
 * action — in the bar or in the "More" menu (`issue-topbar-preferences`).
 * A command missing here is not offered on this issue (no right to it, no
 * project to move to). A picked one either runs, or answers with a
 * sub-menu (a search for the parent, the projects to move to, the widget
 * commands) shown in the menu's place.
 */
export interface IssueMenu {
  commands: Partial<Record<IssueCommand, IssueMenuItem>>;
  pick: (value: string) => IssueSubMenu | undefined;
  /** Name of a sub-menu, for its "back" row. */
  title: (value: string) => string;
}

/**
 * What an issue offers beyond its fields: watch, parent and sub-issue,
 * clone, move, the widgets (fold, show hidden ones, layouts and templates),
 * export (Markdown, print), archive and delete. An issue is a set of
 * widgets laid out by its project: a clone or a moved issue shows in the
 * layout of the project it lands in; a template carries a layout from one
 * project to another.
 */
export function useIssueMenu({
  issue,
  data,
  layout,
  page,
  onDelete,
  onRefresh,
}: {
  issue: IssueDetail;
  data: IssueComposerData;
  /** The project's layout controls — for the widget commands. */
  layout?: IssueLayoutControls;
  /** On the full page: a new reference replaces the address there. */
  page?: boolean;
  onDelete: () => void;
  onRefresh: () => Promise<unknown> | void;
}): IssueMenu {
  const t = useTranslations("issueMenu");
  const tr = useTranslations();
  const format = useFormatter();
  const { toast } = useUI();
  const confirm = useConfirm();
  const { openModal } = useModal();
  const router = useRouter();
  const { openPanel } = useIssueOpen(data.workspaceId);
  const revealed = useHiddenWidgetsRevealed();
  const project = data.projects.find((p) => p.id === issue.project);
  const ref = project ? `${project.prefix}-${issue.key}` : String(issue.key);
  const canEdit = issue.access.canEdit;
  const canCreate = data.creatableProjectIds.includes(issue.project);
  const targets = data.projects.filter(
    (p) => p.id !== issue.project && data.creatableProjectIds.includes(p.id),
  );
  const initialStatus = defaultStatusId(data.statuses, issue.project);
  const archived = !!issue.archivedAt;
  const shownLayout = layout?.layout;
  const hasShowRules = !!shownLayout?.fields.some((f) => f.config?.show);

  const refresh = async () => {
    await onRefresh();
    router.refresh();
  };

  /** Shows another issue (the clone, the moved one under its new
   *  reference) where this one is — in the same panel or on the page. */
  const show = (identifier: string) => {
    if (page) router.replace(issuePath(data.workspaceId, identifier));
    else openPanel(identifier);
  };

  /** Says whether a write failed; one that went through is this person's
   *  own, so the "something changed" banner leaves it out. */
  const failed = (result: object) => {
    if ("error" in result && typeof result.error === "string") {
      toast(result.error);
      return true;
    }
    markLocalMutation();
    return false;
  };

  const item = (
    value: string,
    label: string,
    icon: string,
    extra: Partial<IssueMenuItem> = {},
  ): IssueMenuItem => ({
    value,
    label,
    iconName: icon,
    icon: <Icon icon={icon} width={15} />,
    ...extra,
  });
  const when = <T,>(on: unknown, ...items: T[]) => (on ? items : []);

  const commands: IssueMenu["commands"] = {
    watch: issue.watching
      ? item("unwatch", t("unwatch"), "lucide:eye-off")
      : item("watch", t("watch"), "lucide:eye"),
    parent: canEdit
      ? item(
          "parent",
          issue.parent ? t("changeParent") : t("setParent"),
          "lucide:corner-left-up",
          { submenu: true },
        )
      : undefined,
    subIssue:
      canEdit && canCreate && initialStatus
        ? item("subIssue", t("createSubIssue"), "lucide:list-plus")
        : undefined,
    clone: canCreate
      ? item("clone", t("clone"), "lucide:copy-plus")
      : undefined,
    move:
      canEdit && targets.length > 0
        ? item("move", t("move"), "lucide:folder-input", { submenu: true })
        : undefined,
    widgets: shownLayout
      ? item("widgets", t("widgets"), "lucide:blocks", {
          hint: "›",
          submenu: true,
        })
      : undefined,
    export: item("export", t("export"), "lucide:file-output", {
      hint: "›",
      submenu: true,
    }),
    archive: canEdit
      ? archived
        ? item("unarchive", t("unarchive"), "lucide:archive-restore")
        : item("archive", t("archive"), "lucide:archive")
      : undefined,
    delete: issue.access.canDelete
      ? item("delete", t("delete"), "lucide:trash-2", { danger: true })
      : undefined,
  };

  const archive = async (value: boolean) => {
    const result = await setIssueArchived(issue.id, value);
    if (failed(result)) return;
    toast(value ? t("archived", { ref }) : t("unarchived", { ref }));
    await refresh();
  };

  const watch = async (value: boolean) => {
    const result = await setIssueWatching(issue.id, value);
    if (failed(result)) return;
    toast(value ? t("watching", { ref }) : t("notWatching", { ref }));
    await refresh();
  };

  const clone = async (options: CloneOptions) => {
    const result = await cloneIssue(issue.id, options);
    if (failed(result) || !("ref" in result)) return;
    toast(t("cloned", { ref: result.ref }));
    router.refresh();
    show(result.ref);
  };

  const remove = async () => {
    const yes = await confirm({
      title: t("deleteTitle", { ref }),
      description: t("deleteText"),
      confirmLabel: t("delete"),
      cancelLabel: t("cancel"),
      danger: true,
    });
    if (yes) onDelete();
  };

  const markdown = () =>
    issueToMarkdown(issue, data, shownLayout, {
      field: (key) =>
        ({
          description: tr("issueMenu.mdDescription"),
          parent: tr("relations.parent"),
          subIssues: tr("relations.subIssues"),
          relations: tr("relations.title"),
          attachments: tr("attachments.title"),
          comments: tr("issueMenu.mdComments"),
          storyPoints: tr("fields.storyPoints"),
          estimateHours: tr("fields.estimateHours"),
          dueDate: tr("fields.dueDate"),
          status: tr("fields.status"),
          priority: tr("fields.priority"),
          type: tr("fields.type"),
          assignee: tr("fields.assignee"),
          labels: tr("fields.labels"),
          project: tr("fields.project"),
          creator: tr("fields.creator"),
          created: tr("fields.created"),
          updated: tr("fields.updated"),
        })[key] ?? key,
      relation: (type, direction) =>
        type === "BLOCKS"
          ? tr(
              direction === "outgoing"
                ? "relations.blocks"
                : "relations.blockedBy",
            )
          : type === "DUPLICATES"
            ? tr(
                direction === "outgoing"
                  ? "relations.duplicateOf"
                  : "relations.duplicatedBy",
              )
            : tr("relations.relatesTo"),
      date: (ms) => format.dateTime(new Date(ms), { dateStyle: "medium" }),
      archived: t("mdArchived"),
    });

  const copyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(markdown());
      toast(t("markdownCopied"));
    } catch {
      toast(tr("toast.copyFailed"));
    }
  };

  const downloadMarkdown = () => {
    const blob = new Blob([markdown()], {
      type: "text/markdown;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${ref}.md`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const applyLayout = async (
    source: { template: string } | { project: string },
  ) => {
    const layouts = await loadIssueLayoutSource(issue.project, source);
    if (!layouts || !layout) {
      toast(t("layoutFailed"));
      return;
    }
    layout.adopt(layouts);
    toast(t("layoutApplied"));
  };

  const saveTemplate = () => {
    const layouts = layout?.layouts;
    if (!layouts) return;
    openModal(({ close }) => (
      <SaveLayoutTemplateDialog
        projectId={issue.project}
        close={close}
        onSave={async (name) => {
          const saved = await saveIssueLayoutTemplate(issue.project, {
            name,
            ...layouts,
          });
          toast(saved ? t("templateSaved", { name }) : t("templateFailed"));
        }}
      />
    ));
  };

  const run = (value: string) => {
    switch (value) {
      case "collapseAll":
        foldAllIssueWidgets(true);
        return;
      case "expandAll":
        foldAllIssueWidgets(false);
        return;
      case "showHidden":
      case "hideHidden":
        revealHiddenIssueWidgets(value === "showHidden");
        return;
      case "saveTemplate":
        saveTemplate();
        return;
      case "copyMarkdown":
        void copyMarkdown();
        return;
      case "downloadMarkdown":
        downloadMarkdown();
        return;
      case "print":
        openModal(({ close }) => (
          <IssuePrintPreview
            issue={issue}
            data={data}
            close={close}
            onPrint={printIssue}
          />
        ));
        return;
    }
  };

  /** A plain list of commands; one may open a further sub-menu. */
  const commandList =
    (items: IssueMenuItem[]): IssueSubMenu =>
    (done, open) => (
      <SelectMenu
        value={null}
        items={items}
        onPick={(value) => {
          if (value === "applyLayout") {
            open(value);
            return;
          }
          done();
          run(String(value));
        }}
        // No `onClose`: a row that opens a deeper sub-menu must not close
        // the menu after it (Escape closes it through the popover).
      />
    );

  const widgetsMenu = commandList([
    item("collapseAll", t("collapseAll"), "lucide:chevrons-down-up"),
    item("expandAll", t("expandAll"), "lucide:chevrons-up-down"),
    ...when(
      hasShowRules,
      revealed
        ? item("hideHidden", t("hideHidden"), "lucide:eye-off")
        : item("showHidden", t("showHidden"), "lucide:eye"),
    ),
    ...when(
      layout?.layouts && !layout.editing,
      item("applyLayout", t("applyLayout"), "lucide:layout-template", {
        hint: "›",
      }),
    ),
    ...when(
      layout?.layouts && layout.permissions?.project,
      item("saveTemplate", t("saveTemplateMenu"), "lucide:bookmark-plus"),
    ),
  ]);

  const exportMenu = commandList([
    item("copyMarkdown", t("copyMarkdown"), "lucide:clipboard-copy"),
    item("downloadMarkdown", t("downloadMarkdown"), "lucide:download"),
    item("print", t("print"), "lucide:printer"),
  ]);

  const parentMenu: IssueSubMenu = (done) => {
    const exclude = new Set(
      [issue.id, issue.parent?.id, ...issue.children.map((c) => c.id)].filter(
        (id): id is string => !!id,
      ),
    );
    const setParent = async (parentId: string | null) => {
      done();
      const result = await setIssueParent(issue.id, parentId);
      if (failed(result)) return;
      await refresh();
    };
    return (
      <SelectMenu
        searchable
        placeholder={t("searchIssue")}
        value={null}
        items={[
          ...when(
            issue.parent,
            item("", t("removeParent"), "lucide:unlink") as ISelectItem,
          ),
          ...toItems(data.searchIssues, exclude, data.projects, data.statuses),
        ]}
        onPick={(value) => setParent(value ? String(value) : null)}
        onClose={done}
        emptyState={() => <SelectEmpty>{t("noMatches")}</SelectEmpty>}
      />
    );
  };

  /** The issue's values `projectId` doesn't offer, each with the choices
   *  there and a suggestion (BARY-283). */
  const moveMappings = (projectId: string): MoveMapping[] => {
    const fallback = moveFallbacks(issue, projectId, data);
    const offered = <
      T extends {
        id: string | number;
        name: string;
        projectId?: string | null;
        hiddenIn?: string[];
      },
    >(
      list: readonly T[],
    ) =>
      list
        .filter((v) => offeredIn(v, projectId))
        .map((v) => ({ value: String(v.id), label: v.name }));
    const nameOf = (
      list: readonly { id: string | number; name: string }[],
      id: string | number,
    ) => list.find((v) => v.id === id)?.name ?? String(id);
    const result: MoveMapping[] = [];
    if (fallback.status !== undefined)
      result.push({
        field: "status",
        label: tr("fields.status"),
        from: nameOf(data.statuses, issue.status),
        options: offered(data.statuses),
        value: fallback.status,
      });
    if (fallback.type !== undefined)
      result.push({
        field: "type",
        label: tr("fields.type"),
        from: nameOf(data.issueTypes, issue.type),
        options: offered(data.issueTypes),
        value: fallback.type,
      });
    if (fallback.priority !== undefined)
      result.push({
        field: "priority",
        label: tr("fields.priority"),
        from: nameOf(data.priorities, issue.priority),
        options: offered([...data.priorities].sort((a, b) => b.id - a.id)),
        value: String(fallback.priority),
      });
    return result;
  };

  const moveMenu: IssueSubMenu = (done) => (
    <SelectMenu
      searchable={targets.length > 6}
      placeholder={t("searchProject")}
      value={null}
      items={targets.map((p) => ({
        value: p.id,
        label: p.name,
        hint: p.prefix,
        icon: (
          <Icon
            icon="lucide:folder"
            width={15}
            color={p.color}
            aria-hidden="true"
          />
        ),
      }))}
      onPick={async (value) => {
        done();
        const target = targets.find((p) => p.id === value);
        if (!target) return;
        const title = t("moveTitle", { ref, project: target.name });
        const text = t("moveText", { prefix: target.prefix });
        const move = async (values?: Partial<WorkflowValues>) => {
          const result = await moveIssueToProject(issue.id, target.id, values);
          if (failed(result) || !("ref" in result)) return;
          toast(t("moved", { ref: result.ref }));
          router.refresh();
          show(result.ref);
        };
        const mappings = moveMappings(target.id);
        if (mappings.length > 0) {
          openModal(({ close }) => (
            <MoveIssueDialog
              title={title}
              text={text}
              mappings={mappings}
              close={close}
              onMove={(values) => void move(values)}
            />
          ));
          return;
        }
        const yes = await confirm({
          title,
          description: text,
          confirmLabel: t("moveConfirm"),
          cancelLabel: t("cancel"),
        });
        if (yes) await move();
      }}
      onClose={done}
      emptyState={() => <SelectEmpty>{t("noMatches")}</SelectEmpty>}
    />
  );

  const applyMenu: IssueSubMenu = (done) => (
    <ApplyLayoutMenu
      projectId={issue.project}
      projects={data.projects}
      onPick={applyLayout}
      done={done}
    />
  );

  const pick: IssueMenu["pick"] = (value) => {
    switch (value) {
      case "parent":
        return parentMenu;
      case "move":
        return moveMenu;
      case "widgets":
        return widgetsMenu;
      case "export":
        return exportMenu;
      case "applyLayout":
        return applyMenu;
      case "watch":
      case "unwatch":
        void watch(value === "watch");
        return;
      case "subIssue":
        if (initialStatus)
          openModal(({ close }) => (
            <CreateIssueModal
              projectId={issue.project}
              initialStatus={initialStatus}
              data={data}
              close={close}
              onCreated={async (id) => {
                const result = await setIssueParent(id, issue.id);
                if (!failed(result)) await refresh();
              }}
            />
          ));
        return;
      case "clone":
        openModal(({ close }) => (
          <CloneIssueDialog
            title={t("copyTitle", { title: issue.title })}
            hasDescription={!isEmptyDoc(issue.description)}
            hasAssignee={!!issue.assignee}
            subIssues={issue.children.length}
            relations={issue.relations.length}
            close={close}
            onClone={clone}
          />
        ));
        return;
      case "archive":
      case "unarchive":
        void archive(value === "archive");
        return;
      case "delete":
        void remove();
        return;
      default:
        run(value);
    }
  };

  return {
    commands,
    pick,
    title: (value) =>
      ({
        move: t("move"),
        widgets: t("widgets"),
        export: t("export"),
        applyLayout: t("applyLayout"),
      })[value] ?? t("setParent"),
  };
}
