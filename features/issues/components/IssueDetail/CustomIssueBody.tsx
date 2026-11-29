"use client";

import { Icon } from "@iconify/react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { type PointerEvent, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import {
  type IssueLayout,
  type IssueLayoutField,
  type IssueLayoutRegion,
  type IssueLayoutTab,
  isIssueLayoutFieldVisible,
  isIssueLayoutRegion,
  isIssueLayoutTab,
  isProtectedIssueLayoutField,
  issueLayoutFieldMessage,
  issueLayoutTabs,
  moveIssueLayoutField,
  moveIssueLayoutTab,
  moveIssueTabFields,
  nextIssueLayoutTab,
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
import type { IssueLayoutControls } from "./IssueLayoutControls";
import styles from "./issueDetail.module.scss";
import type { IssueDetailLayout } from "./types";

interface LayoutDrop {
  region: IssueLayoutRegion;
  before?: IssueLayoutField;
  tab?: boolean;
  tabBefore?: IssueLayoutTab;
  tabHeader?: boolean;
}

const TAB_DROP_MARGIN = 12;
const TAB_HOVER_DELAY = 550;

function issueLayoutScrollers(target: Element) {
  const scroller = target.closest<HTMLElement>(
    `.${styles.main}, .${styles.body}, .${styles.sidebar}`,
  );
  return scroller ? [scroller] : [];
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
  const [selection, setSelection] = useState<{
    link: string | null;
    tab: IssueLayoutTab;
  }>();
  const tabs = issueLayoutTabs(layout);
  const regions = ["main", "sidebar", ...tabs] as const;
  const tab =
    selection &&
    selection.link === linkedComment &&
    tabs.includes(selection.tab)
      ? selection.tab
      : linkedComment && commentRegion && isIssueLayoutTab(commentRegion)
        ? commentRegion
        : "comments";

  function renderField(
    key: IssueLayoutField,
    layout: IssueDetailLayout,
    active: boolean,
  ) {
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

      case "details":
        return <IssueMeta issue={issue} data={data} layout={layout} />;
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
            layout={layout}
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
    height: number;
    frameHeight?: number;
    origin: LayoutDrop;
    over?: LayoutDrop;
    openedTab?: IssueLayoutTab;
    openingTab?: IssueLayoutTab;
  } | null>(null);
  const shownTab = drag?.openedTab ?? tab;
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
  const fields = layout.fields.filter(({ field }) =>
    isIssueLayoutFieldVisible(field, visibleFields),
  );
  const label = (field: IssueLayoutField) => t(issueLayoutFieldMessage(field));

  function move(
    field: IssueLayoutField,
    region: IssueLayoutRegion,
    before?: IssueLayoutField,
  ) {
    controls.change((draft) =>
      moveIssueLayoutField(draft, field, region, before),
    );
  }

  const root = useRef<HTMLDivElement>(null);
  const tabScroll = useRef<HTMLElement | null>(null);
  const cleanupDrag = useRef<(() => void) | null>(null);
  const displayedDrop = useRef(drag?.over);
  displayedDrop.current = drag?.over;
  // biome-ignore lint/correctness/useExhaustiveDependencies: Switching issues cancels the gesture even when the panel stays mounted.
  useEffect(() => () => cleanupDrag.current?.(), [issue.id]);
  useDragAutoScroll(
    root,
    drag || tabDrag ? "card" : null,
    issueLayoutScrollers,
  );
  useDragAutoScroll(tabScroll, drag || tabDrag ? "column" : null);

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

  function targetAt(
    target: Element | null,
    x: number,
    y: number,
    field: IssueLayoutField,
    openedTab?: IssueLayoutTab,
  ): LayoutDrop | undefined {
    if (!target || !root.current?.contains(target)) return;
    const pane = target.closest<HTMLElement>(
      `.${styles.sidebar}, .${styles.main}, .${styles.body}`,
    );
    const row = pane?.querySelector<HTMLElement>(`nav.${styles.commentsTabs}`);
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
        };
      }
    }
    const area = target.closest<HTMLElement>("[data-layout-region]");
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
    const slot = children.find((child) =>
      child.hasAttribute("data-layout-placeholder"),
    );
    if (slot) {
      const { top, bottom } = slot.getBoundingClientRect();
      const gap = Number.parseFloat(getComputedStyle(list).rowGap) || 0;
      if (y >= top - gap / 2 && y <= bottom + gap / 2) {
        const before = fields.find(
          ({ field }) => field === slot.getAttribute("data-layout-before"),
        )?.field;
        return { region, before };
      }
    }
    for (const child of children) {
      if (child.hasAttribute("data-layout-dragging")) continue;
      const before = fields.find(
        ({ field }) => field === child.getAttribute("data-layout-field"),
      )?.field;
      if (!before) continue;
      const rect = child.getBoundingClientRect();
      if (rect.height > 0 && y < rect.top + rect.height / 2) {
        return { region, before };
      }
    }
    return { region };
  }

  function expandedFrameHeight() {
    // Keep the centered dialog stable when a block leaves its original area.
    return root.current?.closest(`.${styles.expanded}`)
      ? root.current.getBoundingClientRect().height
      : undefined;
  }

  function startFieldDrag(
    event: PointerEvent<HTMLDivElement>,
    field: IssueLayoutField,
  ) {
    if (event.button !== 0 || !event.isPrimary || controls.pending) return;
    if (!(event.target instanceof Element)) return;
    const heading = event.target.closest(
      `.${styles.sectionHead}, .${styles.labelsHead}, .${styles.row}:first-child, .${styles.issueLayoutTitleDragArea}`,
    );
    if (
      !heading ||
      event.target.closest(
        "button, a, input, select, textarea, [contenteditable]",
      )
    )
      return;
    const source = event.currentTarget;
    const origin = fields.find((entry) => entry.field === field);
    if (!origin) return;
    tabScroll.current =
      root.current?.querySelector(`nav.${styles.commentsTabs}`) ?? null;
    const height = source.getBoundingClientRect().height;
    const frameHeight = expandedFrameHeight();
    const siblings = fields.filter((entry) => entry.region === origin.region);
    const initial: LayoutDrop = {
      region: origin.region,
      before: siblings[siblings.indexOf(origin) + 1]?.field,
    };
    let hoveredTab: IssueLayoutTab | undefined;
    let openedTab: IssueLayoutTab | undefined;
    let hoverTimer: ReturnType<typeof setTimeout> | undefined;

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

    const end = () => {
      clearTimeout(hoverTimer);
      cleanupDrag.current = null;
      setDrag(null);
    };
    cleanupDrag.current = startPointerDrag(event, {
      source,
      ghostClass: styles.issueLayoutGhost,
      onStart: () =>
        setDrag({ field, height, frameHeight, origin: initial, over: initial }),
      onMove: (x, y, target) => {
        watchTab(target, x);
        const over = targetAt(target, x, y, field, openedTab) ?? initial;
        setDrag((current) => {
          if (
            !current ||
            (current.over?.region === over?.region &&
              current.over?.before === over?.before &&
              current.over?.tab === over?.tab &&
              current.over?.tabHeader === over?.tabHeader &&
              current.over?.tabBefore === over?.tabBefore)
          )
            return current;
          return { ...current, over };
        });
      },
      onDrop: (x, y, target) => {
        const hit = targetAt(target, x, y, field, openedTab);
        // Inserting the placeholder moves the surrounding rows. Commit the
        // displayed slot when the pointer is still in that region.
        const over =
          hit &&
          displayedDrop.current?.region === hit.region &&
          displayedDrop.current.tab === hit.tab &&
          displayedDrop.current.tabHeader === hit.tabHeader
            ? displayedDrop.current
            : hit;
        end();
        if (over) {
          if (over.tab && isIssueLayoutTab(over.region)) {
            const tab = over.region;
            controls.change((draft) =>
              moveIssueLayoutTab(
                moveIssueLayoutField(draft, field, tab),
                tab,
                over.tabBefore,
              ),
            );
          } else {
            move(field, over.region, over.before);
          }
          if (isIssueLayoutTab(over.region))
            setSelection({ link: linkedComment, tab: over.region });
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
    tabScroll.current = row;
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
    const initial = { before: tabs[tabs.indexOf(source) + 1] };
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
    presentation: IssueDetailLayout,
  ) {
    const active = !isIssueLayoutTab(region) || region === shownTab;
    // Preserve an unfinished comment when switching groups. Other fields
    // mount only in the active group so their shortcuts target visible UI.
    const entries = fields.filter(
      (entry) =>
        entry.region === region && (active || entry.field === "comments"),
    );
    if (!entries.length && !drag && !tabDrag) return null;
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
    const placeholder = over && (
      <div
        key="placeholder"
        className={styles.issueLayoutPlaceholder}
        data-layout-placeholder={!keepSource || undefined}
        data-layout-spacer={keepSource || undefined}
        data-layout-before={over.before}
        style={{ height: tabDrag?.height ?? drag?.height }}
        aria-hidden="true"
      />
    );
    return (
      <div
        className={styles.issueLayoutRegion}
        data-layout-region={region}
        data-layout-list
      >
        {entries
          .map(({ field }, index) => (
            <div
              key={field}
              className={styles.issueLayoutField}
              data-layout-field={field}
              data-layout-dragging={
                drag?.field === field ||
                (tabDrag?.outside && region === tabDrag.source) ||
                undefined
              }
              onPointerDown={(event) => startFieldDrag(event, field)}
            >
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
                    if (
                      event.target !== event.currentTarget ||
                      controls.pending
                    )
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
                    if (
                      event.key === "ArrowLeft" ||
                      event.key === "ArrowRight"
                    ) {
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
                presentation,
                active &&
                  (!isIssueLayoutTab(region) || region === tab) &&
                  (!tabDrag?.outside || region !== tabDrag.source),
              )}
            </div>
          ))
          .flatMap((row) =>
            row.key === over?.before ? [placeholder, row] : [row],
          )}
        {over && !over.before && placeholder}
        {(drag || tabDrag) && (
          <div className={styles.issueLayoutDropZone} aria-hidden="true" />
        )}
      </div>
    );
  }

  const sidebar = renderRegion("sidebar", stacked ? "column" : "aside");
  const main = (
    <>
      {renderRegion("main", "column")}
      {stacked && sidebar}
      <section className={styles.comments} data-layout-region={shownTab}>
        <IssueDiscussionTabs
          tab={shownTab}
          tabs={tabs}
          openingTab={drag?.openingTab}
          openingDelay={TAB_HOVER_DELAY}
          reorder={{
            source: tabDrag?.over ? tabDrag.source : undefined,
            slot: tabDrag?.over && { ...tabDrag.over, width: tabDrag.width },
            onPointerDown: startTabDrag,
            onStep: (id, direction) => {
              const index = tabs.indexOf(id);
              if (tabs[index + direction]) {
                controls.change((draft) =>
                  moveIssueLayoutTab(
                    draft,
                    id,
                    tabs[index + (direction < 0 ? -1 : 2)],
                  ),
                );
              }
            },
          }}
          insertFieldTab={
            drag?.over?.tab ? { before: drag.over.tabBefore } : undefined
          }
          onSelect={(tab) => setSelection({ link: linkedComment, tab })}
        />
        {tabs.map((region) => (
          <div key={region} hidden={region !== shownTab}>
            {renderRegion(region, "column")}
          </div>
        ))}
      </section>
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
