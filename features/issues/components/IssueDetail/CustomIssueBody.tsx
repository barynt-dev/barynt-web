"use client";

import { Icon } from "@iconify/react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { type PointerEvent, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { Tab, Tabs } from "@/components/ui/layout/Tabs/Tabs";
import {
  addIssueLayoutTab,
  canGroupIssueLayoutField,
  groupIssueLayoutFields,
  groupIssueLayoutProperties,
  type IssueLayout,
  type IssueLayoutField,
  type IssueLayoutRegion,
  type IssueLayoutTab,
  isIssueLayoutFieldVisible,
  isIssueLayoutRegion,
  isIssueLayoutTab,
  isProtectedIssueLayoutField,
  issueLayoutFieldKind,
  issueLayoutFieldMessage,
  issueLayoutTabGroups,
  issueLayoutTabMessage,
  issueLayoutTabs,
  moveIssueLayoutField,
  moveIssueLayoutTab,
  moveIssuePropertyGroup,
  moveIssueTabFields,
  nextIssueLayoutTab,
  renameIssueLayoutTab,
  ungroupIssueProperties,
  updateIssuePropertyGroup,
} from "@/features/issues/issue-layout";
import type { IssueComposerData, IssuePatch } from "@/features/issues/types";
import type { DetailFieldKey } from "@/features/projects/detail-fields";
import type { PMDoc } from "@/lib/richtext/types";
import type { IssueDetail } from "@/types";
import { startPointerDrag } from "../Board/pointerDrag";
import { useDragAutoScroll } from "../Board/useDragAutoScroll";
import { IssueAttachments } from "./components/IssueAttachments";
import {
  IssueActivityField,
  IssueCommentField,
  IssueDiscussionTabs,
} from "./components/IssueComments";
import { IssueDescription } from "./components/IssueDescription";
import { IssueLabels } from "./components/IssueLabels";
import { IssueMeta } from "./components/IssueMeta";
import { IssuePlanning } from "./components/IssuePlanning";
import { IssueProperties } from "./components/IssueProperties";
import { IssueRelations } from "./components/IssueRelations";
import { IssueSidebar } from "./components/IssueSidebar";
import { IssueTitle } from "./components/IssueTitle";
import { LayoutNameInput } from "./components/LayoutNameInput";
import type { IssueLayoutControls } from "./IssueLayoutControls";
import styles from "./issueDetail.module.scss";

interface LayoutDrop {
  region: IssueLayoutRegion;
  before?: IssueLayoutField;
  tab?: boolean;
  tabBefore?: IssueLayoutTab;
  tabHeader?: boolean;
  groupId?: IssueLayoutTab;
  /** A property group the field joins (`fields[].group`). */
  group?: string;
}

/**
 * Where a field sits, which decides how it looks (`data-layout-placement`):
 * - `main`: a normal field. Content is a full section; properties line up as
 *   cells of a horizontal bar (label above value).
 * - `tab`: the content of a tab. Content drops the heading the tab already
 *   shows; properties become a key/value sheet with one row each.
 * - `sidebar`: the narrow column. Properties are compact rows; content gets
 *   a small heading.
 * The stacked view has no sidebar column, so its sidebar fields count as
 * `main` and sit right below the title.
 */
type IssueLayoutPlacement = "main" | "tab" | "sidebar";

const TAB_DROP_MARGIN = 12;
const TAB_HOVER_DELAY = 550;
const GROUP_HOVER_DELAY = 550;
type TabGroup = ReturnType<typeof issueLayoutTabGroups>[number];

function issueLayoutScrollers(target: Element) {
  const scroller = target.closest<HTMLElement>(
    `.${styles.main}, .${styles.body}, .${styles.sidebar}`,
  );
  return scroller ? [scroller] : [];
}

function issueLayoutTabScroller(target: Element) {
  return target.closest<HTMLElement>(
    `[data-layout-tab-group] > nav.${styles.commentsTabs}`,
  );
}

interface CustomIssueBodyProps {
  layout: IssueLayout;
  controls: IssueLayoutControls;
  issue: IssueDetail;
  data: IssueComposerData;
  identifier: string;
  visibleFields: Set<DetailFieldKey>;
  stacked: boolean;
  sidebarWidth?: number;
  onPatch: (patch: IssuePatch) => void;
  onComment: (body: PMDoc) => Promise<void>;
  onRefresh: () => Promise<void>;
}

export function CustomIssueBody({
  layout,
  controls,
  issue,
  data,
  identifier,
  visibleFields,
  stacked,
  sidebarWidth,
  onPatch,
  onComment,
  onRefresh,
}: CustomIssueBodyProps) {
  const readOnly = !issue.access.canEdit;

  const linkedComment = useSearchParams().get("comment");
  const commentRegion = layout.fields.find(
    ({ field }) => field === "comments",
  )?.region;
  const [selections, setSelections] = useState<
    Record<string, { link: string | null; tab: IssueLayoutTab }>
  >({});
  const fields = layout.fields.filter(({ field }) =>
    isIssueLayoutFieldVisible(field, visibleFields),
  );
  const tabs = issueLayoutTabs({ ...layout, fields });
  const groups = issueLayoutTabGroups(layout, tabs);
  const regions = ["main", "sidebar", ...tabs] as const;

  function selectedTab(group: TabGroup) {
    const selection = selections[group.id];
    if (selection?.link === linkedComment && group.tabs.includes(selection.tab))
      return selection.tab;
    if (
      linkedComment &&
      commentRegion &&
      isIssueLayoutTab(commentRegion) &&
      group.tabs.includes(commentRegion)
    )
      return commentRegion;
    if (group.tabs.includes("comments")) return "comments";
    return group.tabs[0];
  }

  /** The property group whose title is being edited. */
  const [editingGroup, setEditingGroup] = useState<string | null>(null);

  function selectTab(id: TabGroup["id"], tab: IssueLayoutTab) {
    setSelections((current) => ({
      ...current,
      [id]: { link: linkedComment, tab },
    }));
  }

  function renderField(key: IssueLayoutField, active: boolean) {
    switch (key) {
      case "title":
        return (
          <IssueTitle
            title={issue.title}
            readOnly={readOnly}
            onPatch={onPatch}
          />
        );
      case "comments":
        return (
          <IssueCommentField
            issueId={issue.id}
            workspaceId={data.workspaceId}
            identifier={identifier}
            comments={issue.comments}
            members={data.members}
            me={data.me}
            data={data}
            canUpdateAnyComment={issue.access.canUpdateAnyComment}
            canDeleteAnyComment={issue.access.canDeleteAnyComment}
            onSubmit={onComment}
            onRefresh={onRefresh}
            active={active}
            showHeading
          />
        );
      case "activity":
        return (
          <IssueActivityField
            activity={issue.activity}
            workspaceId={data.workspaceId}
            showHeading
          />
        );

      // Properties always render as rows; the placement styles them.
      case "details":
        return <IssueMeta issue={issue} data={data} layout="aside" />;
      case "description":
        return (
          <IssueDescription
            issueId={issue.id}
            description={issue.description}
            data={data}
            readOnly={readOnly}
            onPatch={onPatch}
            onRefresh={onRefresh}
          />
        );
      case "subIssues":
      case "relations":
        return (
          <IssueRelations
            issue={issue}
            data={data}
            onRefresh={onRefresh}
            section={key}
          />
        );
      case "attachments":
        return (
          <IssueAttachments
            issueId={issue.id}
            attachments={issue.attachments}
            readOnly={readOnly}
            onRefresh={onRefresh}
          />
        );
      case "labels":
        return (
          <IssueLabels
            issue={issue}
            data={data}
            layout="aside"
            onPatch={onPatch}
          />
        );
      case "dueDate":
      case "storyPoints":
      case "estimateHours":
        return (
          <IssuePlanning
            issue={issue}
            layout="aside"
            visibleFields={new Set([key])}
            onPatch={onPatch}
          />
        );
      default:
        return (
          <IssueProperties
            issue={issue}
            data={data}
            layout="aside"
            visibleFields={new Set([key])}
            onPatch={onPatch}
          />
        );
    }
  }

  const t = useTranslations();
  const [drag, setDrag] = useState<{
    field: IssueLayoutField;
    /** Set while a whole property group moves; `field` is its first one. */
    groupId?: string;
    width: number;
    height: number;
    frameHeight?: number;
    origin: LayoutDrop;
    over?: LayoutDrop;
    openedTab?: IssueLayoutTab;
    openingTab?: IssueLayoutTab;
    grouping?: { field: IssueLayoutField; ready: boolean };
  } | null>(null);
  const [tabDrag, setTabDrag] = useState<{
    source: IssueLayoutTab;
    width: number;
    height: number;
    frameHeight?: number;
    over?: { before?: IssueLayoutTab };
    outside?: LayoutDrop;
  } | null>(null);
  const displayedTabDrop = useRef(tabDrag);
  displayedTabDrop.current = tabDrag;
  const label = (field: IssueLayoutField) => t(issueLayoutFieldMessage(field));

  function move(
    field: IssueLayoutField,
    region: IssueLayoutRegion,
    before?: IssueLayoutField,
    group?: string | null,
  ) {
    controls.change((draft) =>
      moveIssueLayoutField(draft, field, region, before, group),
    );
  }

  const root = useRef<HTMLDivElement>(null);
  const cleanupDrag = useRef<(() => void) | null>(null);
  const displayedDrop = useRef(drag?.over);
  displayedDrop.current = drag?.over;
  // biome-ignore lint/correctness/useExhaustiveDependencies: Switching issues cancels the gesture even when the panel stays mounted.
  useEffect(() => () => cleanupDrag.current?.(), [issue.id]);
  useDragAutoScroll(
    root,
    drag || tabDrag ? "card" : null,
    issueLayoutScrollers,
    issueLayoutTabScroller,
  );

  function tabAt(row: HTMLElement, x: number, source?: IssueLayoutTab) {
    const slot = row.querySelector<HTMLElement>("[data-layout-tab-slot]");
    if (slot) {
      const { left, right } = slot.getBoundingClientRect();
      if (x >= left - 2 && x <= right + 2) {
        return tabs.find((tab) => tab === slot.dataset.layoutSlotBefore);
      }
    }
    const before = Array.from(
      row.querySelectorAll<HTMLElement>("[data-layout-sortable]"),
    )
      .filter((element) => element.dataset.layoutRegion !== source)
      .find((element) => {
        const rect = element.getBoundingClientRect();
        return x < rect.left + rect.width / 2;
      });
    return tabs.find((tab) => tab === before?.dataset.layoutRegion);
  }

  /**
   * The region level with a pointer in the gutter beside the fields. The
   * grip sits there, left of its field, so a drag that starts on it would
   * otherwise fall back to the end of the whole pane on its first move.
   */
  function regionBeside(pane: HTMLElement | null, x: number, y: number) {
    const list = pane?.querySelector<HTMLElement>("[data-layout-list]");
    if (!pane || !list) return null;
    const { left, right } = list.getBoundingClientRect();
    if (x >= left && x <= right) return null;
    const probe = document.elementFromPoint(
      Math.min(Math.max(x, left + 1), right - 1),
      y,
    );
    return pane.contains(probe)
      ? (probe?.closest<HTMLElement>("[data-layout-region]") ?? null)
      : null;
  }

  /**
   * The slot inside a property group under the pointer. Only a single
   * property can join a group; content and whole groups pass over it.
   */
  function groupSlotAt(
    target: Element,
    x: number,
    y: number,
    field: IssueLayoutField,
  ): LayoutDrop | undefined {
    if (issueLayoutFieldKind(field) !== "property") return;
    const card = target.closest<HTMLElement>("[data-layout-property-group]");
    const list = card?.querySelector<HTMLElement>(
      "[data-layout-property-group-list]",
    );
    const id = card?.dataset.layoutPropertyGroup;
    const region = list?.dataset.layoutGroupRegion;
    if (!card || !list || !id || !isIssueLayoutRegion(region)) return;
    const across = card.dataset.orientation === "horizontal";
    const style = getComputedStyle(list);
    const rowGap = Number.parseFloat(style.rowGap) || 0;
    const columnGap = Number.parseFloat(style.columnGap) || 0;
    const children = Array.from(list.children);
    const slot = children.find((child) =>
      child.hasAttribute("data-layout-placeholder"),
    );
    if (slot) {
      const r = slot.getBoundingClientRect();
      if (
        y >= r.top - rowGap / 2 &&
        y <= r.bottom + rowGap / 2 &&
        (!across ||
          (x >= r.left - columnGap / 2 && x <= r.right + columnGap / 2))
      ) {
        const before = fields.find(
          (entry) => entry.field === slot.getAttribute("data-layout-before"),
        )?.field;
        return { region, before, group: id };
      }
    }
    for (const child of children) {
      if (
        child.hasAttribute("data-layout-dragging") ||
        child.getAttribute("data-layout-field") === field
      )
        continue;
      const before = fields.find(
        (entry) => entry.field === child.getAttribute("data-layout-field"),
      )?.field;
      if (!before) continue;
      const r = child.getBoundingClientRect();
      if (r.height <= 0) continue;
      const ahead = across
        ? y < r.top || (y <= r.bottom && x < r.left + r.width / 2)
        : y < r.top + r.height / 2;
      if (ahead) return { region, before, group: id };
    }
    return { region, group: id };
  }

  function targetAt(
    target: Element | null,
    x: number,
    y: number,
    field: IssueLayoutField,
    openedTab?: IssueLayoutTab,
  ): LayoutDrop | undefined {
    if (!target || !root.current?.contains(target)) return;
    const inGroup = groupSlotAt(target, x, y, field);
    if (inGroup) return inGroup;
    const pane = target.closest<HTMLElement>(
      `.${styles.sidebar}, .${styles.main}, .${styles.body}`,
    );
    const row =
      pane &&
      Array.from(
        pane.querySelectorAll<HTMLElement>(
          `[data-layout-tab-group] > nav.${styles.commentsTabs}`,
        ),
      ).find((row) => {
        const rect = row.getBoundingClientRect();
        return (
          y >= rect.top - TAB_DROP_MARGIN && y <= rect.bottom + TAB_DROP_MARGIN
        );
      });
    if (row && pane) {
      const rect = row.getBoundingClientRect();
      const viewport = pane.getBoundingClientRect();
      if (
        rect.bottom > viewport.top &&
        rect.top < viewport.bottom &&
        x >= rect.left &&
        x <= rect.right &&
        y >= Math.max(viewport.top, rect.top - TAB_DROP_MARGIN) &&
        y <= Math.min(viewport.bottom, rect.bottom + TAB_DROP_MARGIN)
      ) {
        const header = target.closest<HTMLElement>("[data-layout-sortable]");
        if (header && openedTab && header.dataset.layoutRegion === openedTab) {
          return { region: openedTab, tabHeader: true };
        }
        return {
          region: nextIssueLayoutTab(layout, field),
          tab: true,
          tabBefore: tabAt(row, x),
          groupId: groups.find(
            ({ id }) =>
              id === row.parentElement?.dataset.layoutTabGroup &&
              id !== "discussion",
          )?.id as IssueLayoutTab | undefined,
        };
      }
    }
    const area =
      target.closest<HTMLElement>("[data-layout-region]") ??
      regionBeside(pane, x, y);
    const region =
      (isIssueLayoutRegion(area?.dataset.layoutRegion)
        ? area.dataset.layoutRegion
        : undefined) ??
      (pane?.classList.contains(styles.sidebar)
        ? "sidebar"
        : pane
          ? "main"
          : undefined);
    if (!region) return;

    const list = root.current.querySelector<HTMLElement>(
      `[data-layout-list][data-layout-region="${region}"]`,
    );
    if (!list) return { region };

    // Read the insertion slot from the region as a whole. The placeholder and
    // its surrounding gaps belong to one slot, even when the cursor moves
    // between DOM children or the preview shifts the neighboring fields.
    const children = Array.from(list.children);
    // Properties in a normal area line up side by side as one bar, so their
    // slots depend on the horizontal position too.
    const bar = list.dataset.layoutPlacement === "main";
    const inline = (child: Element) =>
      bar &&
      (child.getAttribute("data-layout-kind") ??
        child.getAttribute("data-layout-placeholder-kind")) === "property";
    const slot = children.find((child) =>
      child.hasAttribute("data-layout-placeholder"),
    );
    if (slot) {
      const { top, bottom, left, right } = slot.getBoundingClientRect();
      const style = getComputedStyle(list);
      const gap = Number.parseFloat(style.rowGap) || 0;
      const columnGap = Number.parseFloat(style.columnGap) || 0;
      if (
        y >= top - gap / 2 &&
        y <= bottom + gap / 2 &&
        (!inline(slot) ||
          (x >= left - columnGap / 2 && x <= right + columnGap / 2))
      ) {
        const before = fields.find(
          ({ field }) => field === slot.getAttribute("data-layout-before"),
        )?.field;
        return { region, before };
      }
    }
    for (const child of children) {
      if (
        child.hasAttribute("data-layout-dragging") ||
        child.getAttribute("data-layout-field") === field
      )
        continue;
      const before = fields.find(
        ({ field }) =>
          field ===
          (child.getAttribute("data-layout-field") ??
            child.getAttribute("data-layout-group-anchor") ??
            child.getAttribute("data-layout-property-group-anchor")),
      )?.field;
      if (!before) continue;
      const rect = child.getBoundingClientRect();
      if (rect.height <= 0) continue;
      const ahead = inline(child)
        ? y < rect.top || (y <= rect.bottom && x < rect.left + rect.width / 2)
        : y < rect.top + rect.height / 2;
      if (ahead) return { region, before };
    }
    return { region };
  }

  function expandedFrameHeight() {
    // Keep the centered dialog stable when a block leaves its original area.
    return root.current?.closest(`.${styles.expanded}`)
      ? root.current.getBoundingClientRect().height
      : undefined;
  }

  /**
   * Drags one field, or with `groupId` a whole property group by its grip
   * (`field` is then the group's first member).
   */
  function startFieldDrag(
    event: PointerEvent<HTMLDivElement>,
    field: IssueLayoutField,
    groupId?: string,
  ) {
    if (event.button !== 0 || !event.isPrimary || controls.pending) return;
    if (!(event.target instanceof Element)) return;
    const heading = event.target.closest(
      groupId
        ? `.${styles.issuePropertyGroupGrip}`
        : `.${styles.sectionHead}, .${styles.labelsHead}, .${styles.row}:first-child, .${styles.issueLayoutTitleDragArea}, .${styles.issueLayoutGrip}`,
    );
    if (
      !heading ||
      event.target.closest(
        "button, a, input, select, textarea, [contenteditable]",
      )
    )
      return;
    // A field inside a group starts its own drag, not the group's.
    event.stopPropagation();
    const source = event.currentTarget;
    const origin = fields.find((entry) => entry.field === field);
    if (!origin) return;
    const kind = issueLayoutFieldKind(field);
    const rect = source.getBoundingClientRect();
    const grabX = event.clientX - rect.left;
    const grabY = event.clientY - rect.top;
    const frameHeight = expandedFrameHeight();
    const following = source.nextElementSibling;
    const nextField =
      following?.getAttribute("data-layout-field") ??
      following?.getAttribute("data-layout-group-anchor") ??
      following?.getAttribute("data-layout-property-group-anchor");
    // Dropped nowhere, a field returns to where it was, group included.
    const initial: LayoutDrop = {
      region: origin.region,
      before: fields.find(({ field }) => field === nextField)?.field,
      ...(!groupId && origin.group && { group: origin.group }),
    };
    let hoveredTab: IssueLayoutTab | undefined;
    let openedTab: IssueLayoutTab | undefined;
    let hoverTimer: ReturnType<typeof setTimeout> | undefined;
    let groupTarget: IssueLayoutField | undefined;
    let groupingReady = false;
    let groupTimer: ReturnType<typeof setTimeout> | undefined;
    let ghost: HTMLElement;

    // Content held over content becomes tabs; a property held over a
    // property becomes (or joins) a property group.
    function groupingAt(target: Element | null, x: number, y: number) {
      if (
        groupId ||
        (kind === "content" && !canGroupIssueLayoutField(field)) ||
        !root.current?.contains(target)
      )
        return;
      const row = target?.closest<HTMLElement>("[data-layout-groupable]");
      if (row?.dataset.layoutGroupable !== kind) return;
      const rect = row.getBoundingClientRect();
      // Cells side by side are crossed sideways, so only their middle counts.
      const across =
        row.dataset.layoutKind === "property" &&
        (row.dataset.layoutPlacement === "main" ||
          row.closest('[data-orientation="horizontal"]') !== null);
      if (across) {
        const edge = Math.min(16, rect.width / 4);
        if (x < rect.left + edge || x > rect.right - edge) return;
      } else {
        const edge = Math.min(10, rect.height / 5);
        if (y < rect.top + edge || y > rect.bottom - edge) return;
      }
      const hovered = fields.find(
        (entry) =>
          entry.field !== field && entry.field === row.dataset.layoutField,
      );
      // Within its own group a property simply moves.
      if (hovered?.group && hovered.group === origin?.group) return;
      return hovered?.field;
    }

    function watchGrouping(next: IssueLayoutField | undefined) {
      if (next === groupTarget) return;
      clearTimeout(groupTimer);
      groupTarget = next;
      groupingReady = false;
      if (next) ghost.dataset.layoutGroupGhost = "waiting";
      else delete ghost.dataset.layoutGroupGhost;
      setDrag(
        (current) =>
          current && {
            ...current,
            grouping: next && { field: next, ready: false },
          },
      );
      if (!next) return;
      groupTimer = setTimeout(() => {
        groupingReady = true;
        ghost.dataset.layoutGroupGhost = "ready";
        setDrag(
          (current) =>
            current && {
              ...current,
              grouping: { field: next, ready: true },
            },
        );
      }, GROUP_HOVER_DELAY);
    }

    function watchTab(target: Element | null, x: number) {
      const header = root.current?.contains(target)
        ? target?.closest<HTMLElement>("[data-layout-sortable]")
        : undefined;
      const rect = header?.getBoundingClientRect();
      const next =
        rect && x > rect.left + 8 && x < rect.right - 8
          ? tabs.find((id) => id === header?.dataset.layoutRegion)
          : undefined;
      if (next === hoveredTab) return;
      clearTimeout(hoverTimer);
      hoveredTab = next;
      setDrag(
        (current) =>
          current && {
            ...current,
            openingTab: next === openedTab ? undefined : next,
          },
      );
      if (!next || next === openedTab) return;
      hoverTimer = setTimeout(() => {
        openedTab = next;
        setDrag(
          (current) =>
            current && {
              ...current,
              openedTab: next,
              openingTab: undefined,
              over: { region: next, tabHeader: true },
            },
        );
      }, TAB_HOVER_DELAY);
    }

    /** A whole group can't open a new tab or nest into another group. */
    function dropFor(hit: LayoutDrop | undefined): LayoutDrop | undefined {
      if (!groupId || !hit) return hit;
      if (hit.tab) return undefined;
      if (hit.group) {
        const anchor = fields.find((entry) => entry.group === hit.group);
        return { region: hit.region, before: anchor?.field };
      }
      return hit;
    }

    const end = () => {
      clearTimeout(hoverTimer);
      clearTimeout(groupTimer);
      cleanupDrag.current = null;
      setDrag(null);
    };
    cleanupDrag.current = startPointerDrag(event, {
      source,
      ghostClass: styles.issueLayoutGhost,
      onStart: (preview) => {
        ghost = preview;
        ghost.dataset.layoutFieldLabel = groupId
          ? (layout.propertyGroups?.[groupId]?.title ??
            t("issueLayout.propertyGroup"))
          : label(field);
        ghost.style.setProperty("--layout-grab-x", `${grabX}px`);
        ghost.style.setProperty("--layout-grab-y", `${grabY}px`);
        setDrag({
          field,
          groupId,
          width: rect.width,
          height: rect.height,
          frameHeight,
          origin: initial,
          over: initial,
        });
      },
      onMove: (x, y, target) => {
        watchTab(target, x);
        const group = groupingAt(target, x, y);
        watchGrouping(group);
        // A moving insertion placeholder can push the field out from under
        // the pointer while the user is holding over it to create tabs.
        if (group) return;
        const over =
          dropFor(targetAt(target, x, y, field, openedTab)) ?? initial;
        setDrag((current) => {
          if (
            !current ||
            (current.over?.region === over?.region &&
              current.over?.before === over?.before &&
              current.over?.tab === over?.tab &&
              current.over?.tabHeader === over?.tabHeader &&
              current.over?.tabBefore === over?.tabBefore &&
              current.over?.groupId === over?.groupId &&
              current.over?.group === over?.group)
          )
            return current;
          return { ...current, over };
        });
      },
      onDrop: (x, y, target) => {
        const group = groupingAt(target, x, y);
        if (group && group === groupTarget && groupingReady) {
          end();
          controls.change((draft) =>
            kind === "property"
              ? groupIssueLayoutProperties(draft, field, group)
              : groupIssueLayoutFields(draft, field, group),
          );
          return;
        }
        const hit = dropFor(targetAt(target, x, y, field, openedTab));
        // Inserting the placeholder moves the surrounding rows. Commit the
        // displayed slot when the pointer is still in that region.
        const over =
          !group &&
          hit &&
          displayedDrop.current?.region === hit.region &&
          displayedDrop.current.tab === hit.tab &&
          displayedDrop.current.tabHeader === hit.tabHeader &&
          displayedDrop.current.group === hit.group
            ? displayedDrop.current
            : hit;
        end();
        if (over && groupId) {
          controls.change((draft) =>
            moveIssuePropertyGroup(draft, groupId, over.region, over.before),
          );
          const region = over.region;
          const tabGroup = groups.find(
            ({ tabs }) => isIssueLayoutTab(region) && tabs.includes(region),
          );
          if (tabGroup && isIssueLayoutTab(region))
            selectTab(tabGroup.id, region);
        } else if (over) {
          if (over.tab && isIssueLayoutTab(over.region)) {
            const tab = over.region;
            controls.change((draft) =>
              addIssueLayoutTab(
                draft,
                field,
                tab,
                over.tabBefore,
                over.groupId,
              ),
            );
            selectTab(over.groupId ?? "discussion", tab);
          } else {
            move(field, over.region, over.before, over.group ?? null);
            const region = over.region;
            const group = groups.find(
              ({ tabs }) => isIssueLayoutTab(region) && tabs.includes(region),
            );
            if (group && isIssueLayoutTab(region)) selectTab(group.id, region);
          }
        }
      },
      onCancel: end,
    });
  }

  function startTabDrag(
    event: PointerEvent<HTMLDivElement>,
    source: IssueLayoutTab,
  ) {
    if (
      event.button !== 0 ||
      !event.isPrimary ||
      controls.pending ||
      drag ||
      tabDrag
    )
      return;
    const row = event.currentTarget.closest("nav");
    if (!row) return;
    const siblings =
      groups.find(({ tabs }) => tabs.includes(source))?.tabs ?? [];
    const first = layout.fields.find((field) => field.region === source);
    const { width, height: tabHeight } =
      event.currentTarget.getBoundingClientRect();
    const height =
      root.current
        ?.querySelector<HTMLElement>(
          `[data-layout-list][data-layout-region="${source}"]`,
        )
        ?.getBoundingClientRect().height || tabHeight;
    const dimensions = {
      source,
      width,
      height,
      frameHeight: expandedFrameHeight(),
    };
    const initial = { before: siblings[siblings.indexOf(source) + 1] };
    function findSlot(x: number, target: Element | null) {
      if (!row?.contains(target)) return;
      return { before: tabAt(row, x, source) };
    }
    function findOutside(x: number, y: number, target: Element | null) {
      if (!first) return;
      const hit = targetAt(target, x, y, first.field);
      return hit && (hit.region === "main" || hit.region === "sidebar")
        ? hit
        : undefined;
    }
    const end = () => {
      cleanupDrag.current = null;
      setTabDrag(null);
    };
    cleanupDrag.current = startPointerDrag(event, {
      source: event.currentTarget,
      ghostClass: styles.issueLayoutTabGhost,
      onStart: () => setTabDrag({ ...dimensions, over: initial }),
      onMove: (x, y, target) => {
        const outside = findOutside(x, y, target);
        const over = outside ? undefined : (findSlot(x, target) ?? initial);
        setTabDrag((current) =>
          current?.over?.before === over?.before &&
          current?.outside?.region === outside?.region &&
          current?.outside?.before === outside?.before
            ? current
            : { ...dimensions, over, outside },
        );
      },
      onDrop: (x, y, target) => {
        const displayed = displayedTabDrop.current;
        const slot = row.contains(target)
          ? (displayed?.over ?? findSlot(x, target))
          : undefined;
        const hit = findOutside(x, y, target);
        const outside =
          hit && displayed?.outside?.region === hit.region
            ? displayed.outside
            : hit;
        end();
        if (outside?.region === "main" || outside?.region === "sidebar") {
          const { region, before } = outside;
          controls.change((draft) =>
            moveIssueTabFields(draft, source, region, before),
          );
        } else if (slot) {
          controls.change((draft) =>
            moveIssueLayoutTab(draft, source, slot.before),
          );
        }
      },
      onCancel: end,
    });
  }

  function renderRegion(
    region: IssueLayoutRegion,
    placement: IssueLayoutPlacement,
    selected = true,
    active = true,
    singleTab = false,
    afterTitle?: React.ReactElement | null,
  ) {
    // Preserve an unfinished comment when switching groups. Other fields
    // mount only in the active group so their shortcuts target visible UI.
    const entries = fields.filter(
      (entry) =>
        entry.region === region && (active || entry.field === "comments"),
    );
    const inline =
      region === "main"
        ? groups.filter((group) => group.id !== "discussion")
        : [];
    if (!entries.length && !inline.length && !drag && !tabDrag) return null;
    const keepSource =
      drag?.openedTab &&
      drag.over &&
      isIssueLayoutTab(drag.over.region) &&
      !isIssueLayoutTab(drag.origin.region) &&
      drag.origin.region === region;
    const preview =
      tabDrag?.outside ??
      (drag?.over?.tab || drag?.over?.tabHeader || keepSource
        ? drag?.origin
        : drag?.over);
    const over = preview?.region === region ? preview : undefined;
    // Reuse the original field as the spacer when the frozen slot is still
    // at its source, keeping the neighboring drop target in place.
    const showSource =
      !!drag?.grouping &&
      !!over &&
      over.region === drag.origin.region &&
      over.before === drag.origin.before;
    const draggedKind = drag?.groupId
      ? "group"
      : drag
        ? issueLayoutFieldKind(drag.field)
        : undefined;
    // `cell`: the slot is a cell beside others (a property bar or a group
    // laid out side by side) and takes its line's height, not the field's.
    const makePlaceholder = (cell: boolean) =>
      over &&
      !showSource && (
        <div
          key="placeholder"
          className={styles.issueLayoutPlaceholder}
          data-layout-placeholder={!(keepSource || drag?.grouping) || undefined}
          data-layout-spacer={!!keepSource || undefined}
          data-layout-group-slot={!!drag?.grouping || undefined}
          data-layout-placeholder-field={drag?.field}
          data-layout-placeholder-kind={draggedKind}
          data-layout-before={over.before}
          style={
            {
              height: cell ? undefined : (tabDrag?.height ?? drag?.height),
              // Read only by cells, which keep the dragged cell's width.
              "--layout-placeholder-w": drag ? `${drag.width}px` : undefined,
            } as React.CSSProperties
          }
          aria-hidden="true"
        />
      );
    const placeholder = makePlaceholder(
      placement === "main" && draggedKind === "property",
    );
    const rows: {
      field: IssueLayoutField | null;
      node: React.ReactElement;
      group?: string;
    }[] = entries.map(({ field, group }, index) => {
      const grouping = drag?.grouping?.field === field ? drag : undefined;
      const inGroup = !!group && !!layout.propertyGroups?.[group];
      const kind = issueLayoutFieldKind(field);
      const source = showSource && drag?.field === field;
      // The tab bar already names a single-field tab after this field.
      const labeledByTab =
        !singleTab &&
        isIssueLayoutTab(region) &&
        !layout.tabNames?.[region] &&
        issueLayoutTabMessage(region) === issueLayoutFieldMessage(field);
      return {
        field,
        node: (
          <div
            key={field}
            className={styles.issueLayoutField}
            data-layout-field={field}
            data-layout-kind={issueLayoutFieldKind(field)}
            data-layout-in-tab={
              (!singleTab && isIssueLayoutTab(region)) || undefined
            }
            // In a group, the group's orientation decides the look.
            data-layout-placement={inGroup ? "group" : placement}
            data-layout-tab-labeled={labeledByTab ? field : undefined}
            data-layout-groupable={
              kind === "property"
                ? "property"
                : (region === "main" || singleTab) &&
                    canGroupIssueLayoutField(field)
                  ? "content"
                  : undefined
            }
            data-layout-grouping={
              grouping && (grouping.grouping?.ready ? "ready" : "waiting")
            }
            data-layout-group-source={source || undefined}
            inert={source || undefined}
            data-layout-dragging={
              drag?.field === field ||
              (tabDrag?.outside && region === tabDrag.source) ||
              undefined
            }
            onPointerDown={(event) => startFieldDrag(event, field)}
          >
            {grouping && (
              <div
                className={styles.issueLayoutGroupPreview}
                aria-hidden="true"
                inert
                style={{ animationDuration: `${GROUP_HOVER_DELAY}ms` }}
              >
                {grouping.grouping?.ready && kind === "property" && (
                  <div className={styles.issuePropertyGroupPreview}>
                    <span>{label(field)}</span>
                    <span className={styles.issueLayoutGroupIncomingTab}>
                      {label(grouping.field)}
                    </span>
                  </div>
                )}
                {grouping.grouping?.ready && kind === "content" && (
                  <Tabs
                    indicator="top"
                    label={label(field)}
                    className={styles.issueLayoutGroupTabs}
                  >
                    <Tab active>{label(field)}</Tab>
                    <Tab className={styles.issueLayoutGroupIncomingTab}>
                      {label(grouping.field)}
                    </Tab>
                  </Tabs>
                )}
              </div>
            )}
            <span className={styles.issueLayoutGrip} aria-hidden="true">
              <Icon icon="lucide:grip-vertical" width={13} />
            </span>
            {field === "title" && (
              <span
                className={styles.issueLayoutTitleDragArea}
                data-layout-title-drag
                aria-hidden="true"
              />
            )}
            {!isProtectedIssueLayoutField(field) && (
              <Button
                variant="ghost"
                size="sm"
                disabled={controls.pending}
                className={styles.issueLayoutRemove}
                icon={<Icon icon="lucide:x" width={15} />}
                title={t("issueLayout.remove", { field: label(field) })}
                aria-label={t("issueLayout.remove", { field: label(field) })}
                aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight"
                onKeyDown={(event) => {
                  if (event.target !== event.currentTarget || controls.pending)
                    return;
                  const direction = {
                    ArrowUp: -1,
                    ArrowDown: 1,
                    ArrowLeft: -1,
                    ArrowRight: 1,
                  }[event.key];
                  if (!direction) return;
                  event.preventDefault();
                  event.stopPropagation();
                  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                    const next = regions[regions.indexOf(region) + direction];
                    if (next) move(field, next);
                    return;
                  }
                  if (entries[index + direction]) {
                    move(
                      field,
                      region,
                      entries[index + (direction < 0 ? -1 : 2)]?.field,
                    );
                  }
                }}
                onClick={() =>
                  controls.change((draft) => ({
                    ...draft,
                    fields: draft.fields.filter(
                      (entry) => entry.field !== field,
                    ),
                  }))
                }
              />
            )}
            {renderField(
              field,
              active &&
                selected &&
                (!tabDrag?.outside || region !== tabDrag.source),
            )}
          </div>
        ),
      };
    });
    // Members of a property group render together as one card, at the place
    // of the first member.
    const memberRows = new Map<string, typeof rows>();
    const collapsed: typeof rows = [];
    rows.forEach((row, index) => {
      const group = entries[index]?.group;
      if (!group || !layout.propertyGroups?.[group]) {
        collapsed.push(row);
        return;
      }
      const list = memberRows.get(group);
      if (list) list.push(row);
      else {
        memberRows.set(group, [row]);
        collapsed.push({ field: row.field, node: row.node, group });
      }
    });
    rows.splice(
      0,
      rows.length,
      ...collapsed.map((row) =>
        row.group
          ? {
              field: row.field,
              node:
                renderPropertyGroup(
                  row.group,
                  region,
                  placement,
                  memberRows.get(row.group) ?? [],
                  over?.group === row.group ? over : undefined,
                  makePlaceholder(
                    layout.propertyGroups?.[row.group]?.orientation ===
                      "horizontal",
                  ),
                ) ?? row.node,
            }
          : row,
      ),
    );
    for (const group of inline) {
      const anchor = fields.find(
        ({ region }) => isIssueLayoutTab(region) && group.tabs.includes(region),
      );
      const node = anchor && renderTabGroup(group, anchor.field);
      if (anchor && node)
        rows.push({
          field: anchor.field,
          node,
        });
    }
    if (inline.length) {
      const order = fields.map(({ field }) => field);
      rows.sort(
        (a, b) =>
          order.indexOf(a.field ?? "title") - order.indexOf(b.field ?? "title"),
      );
    }
    if (afterTitle) {
      const title = rows.findIndex(({ field }) => field === "title");
      // No field of its own, so no drop slot opens in front of it twice.
      rows.splice(title + 1, 0, { field: null, node: afterTitle });
    }
    return (
      <div
        key={`region:${region}`}
        className={styles.issueLayoutRegion}
        data-layout-region={region}
        data-layout-placement={placement}
        data-layout-list
      >
        {rows.flatMap(({ field, node }) =>
          !over?.group && field === over?.before ? [placeholder, node] : [node],
        )}
        {over && !over.before && !over.group && placeholder}
        {(drag || tabDrag) && (
          <div className={styles.issueLayoutDropZone} aria-hidden="true" />
        )}
      </div>
    );
  }

  function renderPropertyGroup(
    id: string,
    region: IssueLayoutRegion,
    placement: IssueLayoutPlacement,
    members: { field: IssueLayoutField | null; node: React.ReactElement }[],
    over: LayoutDrop | undefined,
    placeholder: React.ReactNode,
  ) {
    const config = layout.propertyGroups?.[id];
    const anchor = members[0]?.field;
    if (!config || !anchor) return null;
    const title = config.title;
    const editing = editingGroup === id;
    const horizontal = config.orientation === "horizontal";
    const name = title ?? t("issueLayout.propertyGroup");
    const inside = over && members.some(({ field }) => field === over.before);
    return (
      <div
        key={`group:${id}`}
        className={styles.issuePropertyGroup}
        data-layout-property-group={id}
        data-layout-property-group-anchor={anchor}
        data-layout-placement={placement}
        data-orientation={config.orientation}
        data-layout-dragging={drag?.groupId === id || undefined}
        onPointerDown={(event) => startFieldDrag(event, anchor, id)}
      >
        {(title || editing) && (
          <header className={styles.issuePropertyGroupHead}>
            {editing ? (
              <LayoutNameInput
                className={styles.issuePropertyGroupTitleInput}
                initial={title ?? ""}
                placeholder={t("issueLayout.groupTitlePlaceholder")}
                label={t("issueLayout.groupRename")}
                onDone={(next) => {
                  setEditingGroup(null);
                  if (next !== undefined)
                    controls.change((draft) =>
                      updateIssuePropertyGroup(draft, id, { title: next }),
                    );
                }}
              />
            ) : (
              <h4
                className={styles.issuePropertyGroupTitle}
                onDoubleClick={() => setEditingGroup(id)}
              >
                {title}
              </h4>
            )}
          </header>
        )}
        <div
          className={styles.issuePropertyGroupList}
          data-layout-property-group-list={id}
          data-layout-group-region={region}
        >
          {members.flatMap(({ field, node }) =>
            over && field === over.before ? [placeholder, node] : [node],
          )}
          {over && !inside && placeholder}
        </div>
        {!drag && !tabDrag && (
          <div
            className={styles.issuePropertyGroupTools}
            role="toolbar"
            aria-label={t("issueLayout.groupTools", { title: name })}
          >
            <span
              className={styles.issuePropertyGroupGrip}
              title={t("issueLayout.groupMove")}
              aria-hidden="true"
            >
              <Icon icon="lucide:grip-horizontal" width={14} />
            </span>
            <Button
              variant="ghost"
              size="sm"
              disabled={controls.pending}
              icon={
                <Icon
                  icon={horizontal ? "lucide:rows-3" : "lucide:columns-3"}
                  width={14}
                />
              }
              title={t(
                horizontal
                  ? "issueLayout.groupVertical"
                  : "issueLayout.groupHorizontal",
              )}
              aria-label={t(
                horizontal
                  ? "issueLayout.groupVertical"
                  : "issueLayout.groupHorizontal",
              )}
              onClick={() =>
                controls.change((draft) =>
                  updateIssuePropertyGroup(draft, id, {
                    orientation: horizontal ? "vertical" : "horizontal",
                  }),
                )
              }
            />
            <Button
              variant="ghost"
              size="sm"
              disabled={controls.pending}
              icon={<Icon icon="lucide:pencil" width={14} />}
              title={t("issueLayout.groupRename")}
              aria-label={t("issueLayout.groupRename")}
              onClick={() => setEditingGroup(id)}
            />
            <Button
              variant="ghost"
              size="sm"
              disabled={controls.pending}
              icon={<Icon icon="lucide:ungroup" width={14} />}
              title={t("issueLayout.ungroup")}
              aria-label={t("issueLayout.ungroup")}
              onClick={() =>
                controls.change((draft) => ungroupIssueProperties(draft, id))
              }
            />
          </div>
        )}
      </div>
    );
  }

  function renderTabGroup(group: TabGroup, anchor?: IssueLayoutField) {
    const tab = selectedTab(group);
    if (!tab) return null;
    const shownTab =
      drag?.openedTab && group.tabs.includes(drag.openedTab)
        ? drag.openedTab
        : tab;
    const hasBar = group.tabs.length > 1;
    return (
      <section
        key={group.id}
        className={hasBar ? styles.comments : undefined}
        data-layout-tab-group={group.id}
        data-layout-group-anchor={anchor}
        data-layout-region={shownTab}
      >
        {hasBar && (
          <IssueDiscussionTabs
            tab={shownTab}
            tabs={group.tabs}
            openingTab={drag?.openingTab}
            openingDelay={TAB_HOVER_DELAY}
            reorder={{
              source: tabDrag?.over ? tabDrag.source : undefined,
              slot:
                tabDrag?.over && group.tabs.includes(tabDrag.source)
                  ? { ...tabDrag.over, width: tabDrag.width }
                  : undefined,
              onPointerDown: startTabDrag,
              onStep: (id, direction) => {
                const index = group.tabs.indexOf(id);
                if (group.tabs[index + direction]) {
                  controls.change((draft) =>
                    moveIssueLayoutTab(
                      draft,
                      id,
                      group.tabs[index + (direction < 0 ? -1 : 2)],
                    ),
                  );
                }
              },
            }}
            insertFieldTab={
              drag?.over?.tab &&
              (drag.over.groupId ?? "discussion") === group.id
                ? { before: drag.over.tabBefore }
                : undefined
            }
            onSelect={(tab) => selectTab(group.id, tab)}
            names={layout.tabNames}
            onRename={
              controls.pending || drag || tabDrag
                ? undefined
                : (id, name) =>
                    controls.change((draft) =>
                      renameIssueLayoutTab(draft, id, name),
                    )
            }
          />
        )}
        {group.tabs.map((region) => (
          <div key={region} hidden={region !== shownTab}>
            {renderRegion(
              region,
              hasBar ? "tab" : "main",
              region === tab,
              region === shownTab,
              !hasBar,
            )}
          </div>
        ))}
      </section>
    );
  }

  const sidebar = renderRegion("sidebar", stacked ? "main" : "sidebar");
  const discussion = groups.find(({ id }) => id === "discussion");
  const titleInMain = fields.some(
    ({ field, region }) => field === "title" && region === "main",
  );
  // Without a sidebar column, its fields (mostly properties) follow the
  // title, where status and assignee stay in view without scrolling.
  const main = (
    <>
      {stacked && !titleInMain && sidebar}
      {renderRegion(
        "main",
        "main",
        true,
        true,
        false,
        stacked && titleInMain ? sidebar : undefined,
      )}
      {discussion && renderTabGroup(discussion)}
    </>
  );

  return stacked ? (
    <div ref={root} className={styles.stack}>
      <div className={styles.body}>{main}</div>
    </div>
  ) : (
    <div
      ref={root}
      className={styles.split}
      style={{ height: tabDrag?.frameHeight ?? drag?.frameHeight }}
    >
      <div className={styles.main}>{main}</div>
      {sidebar && (
        <IssueSidebar
          issue={issue}
          data={data}
          defaultWidth={sidebarWidth}
          onPatch={onPatch}
        >
          {sidebar}
        </IssueSidebar>
      )}
    </div>
  );
}
