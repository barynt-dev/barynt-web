"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { type DragEvent, useState } from "react";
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
    over?: string;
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

  function dropProps(region: IssueLayoutRegion, before?: IssueLayoutField) {
    const target = before ?? region;
    return {
      "data-layout-over": drag?.over === target || undefined,
      onDragOver(event: DragEvent<HTMLElement>) {
        if (!drag || controls.pending) return;
        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect = "move";
        setDrag((current) =>
          current && current.over !== target
            ? { ...current, over: target }
            : current,
        );
      },
      onDrop(event: DragEvent<HTMLElement>) {
        if (!drag || controls.pending) return;
        event.preventDefault();
        event.stopPropagation();
        move(drag.field, region, before);
        setDrag(null);
      },
    };
  }

  function renderRegion(
    region: IssueLayoutRegion,
    presentation: IssueDetailLayout,
  ) {
    const entries = fields.filter((entry) => entry.region === region);
    if (!entries.length && !drag) return null;
    return (
      <div className={styles.issueLayoutRegion} {...dropProps(region)}>
        {entries.map(({ field }, index) => (
          <div
            key={field}
            className={styles.issueLayoutField}
            {...dropProps(region, field)}
          >
            <div className={styles.issueLayoutFieldActions}>
              <Button
                variant="ghost"
                size="sm"
                draggable={!controls.pending}
                disabled={controls.pending}
                icon={<Icon icon="lucide:grip-vertical" width={15} />}
                title={t("issueLayout.drag", { field: label(field) })}
                aria-label={t("issueLayout.drag", { field: label(field) })}
                onDragStart={(event) => {
                  event.dataTransfer.setData("text/plain", field);
                  event.dataTransfer.effectAllowed = "move";
                  setDrag({ field });
                }}
                onDragEnd={() => setDrag(null)}
                onKeyDown={(event) => {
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
              />
              <Button
                variant="ghost"
                size="sm"
                disabled={controls.pending}
                icon={<Icon icon="lucide:x" width={15} />}
                title={t("issueLayout.remove", { field: label(field) })}
                aria-label={t("issueLayout.remove", { field: label(field) })}
                onClick={() =>
                  controls.change((draft) => ({
                    fields: draft.fields.filter(
                      (entry) => entry.field !== field,
                    ),
                  }))
                }
              />
            </div>
            {renderField(field, presentation)}
          </div>
        ))}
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
            drop: dropProps("comments"),
          },
          activity: {
            content: renderRegion("activity", "column"),
            drop: dropProps("activity"),
          },
        }}
      />
    </>
  );

  return stacked ? (
    <div className={styles.stack}>
      <div className={styles.body}>{main}</div>
    </div>
  ) : (
    <div className={styles.split}>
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
