"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import {
  Fragment,
  type PointerEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import {
  ISSUE_LAYOUT_REGIONS,
  type IssueLayout,
  type IssueLayoutField,
  type IssueLayoutRegion,
  moveIssueLayoutField,
} from "@/features/issues/issue-layout";
import type { IssueComposerData, IssuePatch } from "@/features/issues/types";
import type { DetailFieldKey } from "@/features/projects/detail-fields";
import type { PMDoc } from "@/lib/richtext/types";
import type { IssueDetail } from "@/types";
import { startPointerDrag } from "../Board/pointerDrag";
import { useDragAutoScroll } from "../Board/useDragAutoScroll";
import { IssueAttachments } from "./components/IssueAttachments";
import { IssueComments } from "./components/IssueComments";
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
  field?: IssueLayoutField;
  side?: "above" | "below";
  tab?: boolean;
}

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

  function renderField(key: IssueLayoutField, layout: IssueDetailLayout) {
    switch (key) {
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
      case "relations":
        return (
          <IssueRelations issue={issue} data={data} onRefresh={onRefresh} />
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
    origin: LayoutDrop;
    over?: LayoutDrop;
  } | null>(null);
  const fields = layout.fields.filter(
    ({ field }) => field === "details" || visibleFields.has(field),
  );
  const label = (field: IssueLayoutField) =>
    field === "attachments" || field === "relations"
      ? t(`${field}.title`)
      : t(`fields.${field}`);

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
  const cleanupDrag = useRef<(() => void) | null>(null);
  const displayedDrop = useRef(drag?.over);
  displayedDrop.current = drag?.over;
  // biome-ignore lint/correctness/useExhaustiveDependencies: Switching issues cancels the gesture even when the panel stays mounted.
  useEffect(() => () => cleanupDrag.current?.(), [issue.id]);
  useDragAutoScroll(root, drag ? "card" : null, issueLayoutScrollers);

  function targetAt(target: Element | null, y: number): LayoutDrop | undefined {
    if (!target || !root.current?.contains(target)) return;
    const area = target.closest<HTMLElement>("[data-layout-region]");
    const region = ISSUE_LAYOUT_REGIONS.find(
      (id) => id === area?.dataset.layoutRegion,
    );
    if (!region) return;
    if (area?.hasAttribute("data-layout-tab")) return { region, tab: true };
    const slot = target.closest<HTMLElement>("[data-layout-placeholder]");
    if (slot) {
      const field = fields.find(
        (entry) => entry.field === slot.dataset.layoutAnchor,
      )?.field;
      return {
        region,
        field,
        side:
          slot.dataset.layoutSide === "above"
            ? "above"
            : field
              ? "below"
              : undefined,
      };
    }
    const row = target.closest<HTMLElement>("[data-layout-field]");
    const field = fields.find(
      (entry) => entry.field === row?.dataset.layoutField,
    )?.field;
    if (!field || !row) {
      const next = Array.from(
        area?.querySelectorAll<HTMLElement>(
          "[data-layout-field]:not([data-layout-dragging])",
        ) ?? [],
      ).find((entry) => y < entry.getBoundingClientRect().top);
      const before = fields.find(
        (entry) => entry.field === next?.dataset.layoutField,
      )?.field;
      return before ? { region, field: before, side: "above" } : { region };
    }
    const rect = row.getBoundingClientRect();
    return {
      region,
      field,
      side: y < rect.top + rect.height / 2 ? "above" : "below",
    };
  }

  function startFieldDrag(
    event: PointerEvent<HTMLDivElement>,
    field: IssueLayoutField,
  ) {
    if (event.button !== 0 || !event.isPrimary || controls.pending) return;
    if (!(event.target instanceof Element)) return;
    const heading = event.target.closest(
      `.${styles.sectionHead}, .${styles.labelsHead}, .${styles.row}:first-child`,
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
    const height = source.getBoundingClientRect().height;
    const initial: LayoutDrop = { region: origin.region, field, side: "above" };
    const end = () => {
      cleanupDrag.current = null;
      setDrag(null);
    };
    cleanupDrag.current = startPointerDrag(event, {
      source,
      ghostClass: styles.issueLayoutGhost,
      onStart: () => setDrag({ field, height, origin: initial, over: initial }),
      onMove: (_x, y, target) => {
        const over = targetAt(target, y) ?? initial;
        setDrag((current) => {
          if (
            !current ||
            (current.over?.region === over?.region &&
              current.over?.field === over?.field &&
              current.over?.side === over?.side &&
              current.over?.tab === over?.tab)
          )
            return current;
          return { ...current, over };
        });
      },
      onDrop: (_x, y, target) => {
        const hit = targetAt(target, y);
        // Inserting the placeholder moves the surrounding rows. Commit the
        // displayed slot when the pointer is still in that region.
        const over =
          hit && displayedDrop.current?.region === hit.region
            ? displayedDrop.current
            : hit;
        end();
        if (!over || over.field === field) return;
        const entries = fields.filter(
          (entry) => entry.region === over.region && entry.field !== field,
        );
        const index = entries.findIndex((entry) => entry.field === over.field);
        const before =
          index < 0
            ? undefined
            : entries[index + Number(over.side === "below")]?.field;
        move(field, over.region, before);
      },
      onCancel: end,
    });
  }

  function renderRegion(
    region: IssueLayoutRegion,
    presentation: IssueDetailLayout,
  ) {
    const entries = fields.filter((entry) => entry.region === region);
    if (!entries.length && !drag) return null;
    const preview = drag?.over?.tab ? drag.origin : drag?.over;
    const over = preview?.region === region ? preview : undefined;
    const placeholder = drag && over && (
      <div
        className={styles.issueLayoutPlaceholder}
        data-layout-placeholder
        data-layout-anchor={over.field}
        data-layout-side={over.side}
        style={{ height: drag.height }}
        aria-hidden="true"
      />
    );
    return (
      <div
        className={styles.issueLayoutRegion}
        data-layout-region={region}
        data-layout-over={
          (drag?.over?.region === region && !drag.over.field) || undefined
        }
      >
        {entries.map(({ field }, index) => (
          <Fragment key={field}>
            {over?.field === field && over.side === "above" && placeholder}
            <div
              className={styles.issueLayoutField}
              data-layout-field={field}
              data-layout-dragging={drag?.field === field || undefined}
              onPointerDown={(event) => startFieldDrag(event, field)}
            >
              <span className={styles.issueLayoutGrip} aria-hidden="true">
                <Icon icon="lucide:grip-vertical" width={13} />
              </span>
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
                    const next =
                      ISSUE_LAYOUT_REGIONS[
                        ISSUE_LAYOUT_REGIONS.indexOf(region) + direction
                      ];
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
                    fields: draft.fields.filter(
                      (entry) => entry.field !== field,
                    ),
                  }))
                }
              />
              {renderField(field, presentation)}
            </div>
            {over?.field === field && over.side === "below" && placeholder}
          </Fragment>
        ))}
        {!over?.field && placeholder}
        {drag && (
          <div className={styles.issueLayoutDropZone} aria-hidden="true" />
        )}
      </div>
    );
  }

  const sidebar = renderRegion("sidebar", stacked ? "column" : "aside");
  const main = (
    <>
      <IssueTitle title={issue.title} readOnly={readOnly} onPatch={onPatch} />
      {renderRegion("main", "column")}
      {stacked && sidebar}
      <IssueComments
        issueId={issue.id}
        workspaceId={data.workspaceId}
        identifier={identifier}
        comments={issue.comments}
        activity={issue.activity}
        members={data.members}
        me={data.me}
        data={data}
        canUpdateAnyComment={issue.access.canUpdateAnyComment}
        canDeleteAnyComment={issue.access.canDeleteAnyComment}
        onSubmit={onComment}
        onRefresh={onRefresh}
        layoutTabs={{
          comments: {
            content: renderRegion("comments", "column"),
            highlight: drag?.over?.region === "comments" && !drag.over.field,
          },
          activity: {
            content: renderRegion("activity", "column"),
            highlight: drag?.over?.region === "activity" && !drag.over.field,
          },
        }}
      />
    </>
  );

  return stacked ? (
    <div ref={root} className={styles.stack}>
      <div className={styles.body}>{main}</div>
    </div>
  ) : (
    <div ref={root} className={styles.split}>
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
