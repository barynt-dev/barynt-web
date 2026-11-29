"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { type DragEvent, useState } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import {
  type IssueDetailArrangement,
  type IssueLayoutField,
  placeIssueField,
} from "@/features/issues/detail-layout";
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
import {
  type IssueArrangementEditor,
  useIssueLayoutFieldLabel,
} from "./IssueLayoutEditor";
import styles from "./issueDetail.module.scss";
import type { IssueDetailLayout } from "./types";

interface ArrangedIssueBodyProps {
  arrangement: IssueDetailArrangement;
  editor: IssueArrangementEditor;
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

export function ArrangedIssueBody({
  arrangement,
  editor,
  issue,
  data,
  identifier,
  visibleFields,
  stacked,
  sidebarWidth,
  onPatch,
  onComment,
  onRefresh,
}: ArrangedIssueBodyProps) {
  const t = useTranslations("issueLayout");
  const all = useTranslations();
  const label = useIssueLayoutFieldLabel();
  const [dragged, setDragged] = useState<IssueLayoutField | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const editing = editor.draft !== null;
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

  const fields = arrangement.fields.filter(
    ({ key, area }) =>
      area !== "hidden" && (key === "details" || visibleFields.has(key)),
  );
  const destinations = [
    { id: "main", title: t("main") },
    { id: "sidebar", title: t("sidebar") },
    { id: "comments", title: all("comments.title") },
    { id: "activity", title: all("issueActivity.title") },
    ...arrangement.tabs,
  ];

  function move(
    key: IssueLayoutField,
    area: string,
    before?: IssueLayoutField,
  ) {
    editor.change((current) => placeIssueField(current, key, area, before));
  }

  function dropTarget(area: string, before?: IssueLayoutField) {
    const id = before ?? area;
    return {
      onDragOver(event: DragEvent<HTMLElement>) {
        if (!editing || !dragged || editor.pending) return;
        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect = "move";
        setTarget(id);
      },
      onDrop(event: DragEvent<HTMLElement>) {
        if (!editing || !dragged || editor.pending) return;
        event.preventDefault();
        event.stopPropagation();
        move(dragged, area, before);
        setDragged(null);
        setTarget(null);
      },
    };
  }

  function renderArea(area: string, layout: IssueDetailLayout) {
    const entries = fields.filter((field) => field.area === area);
    if (!editing && entries.length === 0) return null;
    return (
      <div
        className={styles.arrangedFields}
        data-drop={(editing && target === area) || undefined}
        {...dropTarget(area)}
      >
        {editing && entries.length === 0 && (
          <div className={styles.layoutDropEmpty}>{t("dropHere")}</div>
        )}
        {entries.map(({ key }, index) => (
          <div
            key={key}
            className={editing ? styles.layoutField : undefined}
            data-drop={(editing && target === key) || undefined}
            {...dropTarget(area, key)}
          >
            {editing && (
              <div className={styles.layoutFieldHeader}>
                {/* biome-ignore lint/a11y/noStaticElementInteractions: The adjacent placement and move controls provide keyboard access. */}
                <span
                  className={styles.layoutDragHandle}
                  draggable={!editor.pending}
                  title={t("dragField", { field: label(key) })}
                  onDragStart={(event) => {
                    event.dataTransfer.effectAllowed = "move";
                    event.dataTransfer.setData("text/plain", key);
                    setDragged(key);
                  }}
                  onDragEnd={() => {
                    setDragged(null);
                    setTarget(null);
                  }}
                >
                  <Icon icon="lucide:grip-vertical" width={15} />
                  {label(key)}
                </span>
                <select
                  aria-label={t("moveField", { field: label(key) })}
                  value={area}
                  disabled={editor.pending}
                  onChange={(event) => move(key, event.target.value)}
                >
                  {destinations.map(({ id, title }) => (
                    <option key={id} value={id}>
                      {title}
                    </option>
                  ))}
                </select>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={editor.pending || index === 0}
                  aria-label={t("moveUp", { field: label(key) })}
                  icon={<Icon icon="lucide:arrow-up" width={14} />}
                  onClick={() => move(key, area, entries[index - 1]?.key)}
                />
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={editor.pending}
                  aria-label={t("removeField", { field: label(key) })}
                  title={t("removeField", { field: label(key) })}
                  icon={<Icon icon="lucide:x" width={14} />}
                  onClick={() => move(key, "hidden")}
                />
              </div>
            )}
            {renderField(key, layout)}
          </div>
        ))}
        {editing && entries.length > 0 && (
          <div className={styles.layoutDropEnd} aria-hidden="true" />
        )}
      </div>
    );
  }

  const extraTabs = arrangement.tabs
    .filter(({ id }) => editing || fields.some(({ area }) => area === id))
    .map(({ id, title }) => ({
      id,
      title,
      dropTarget: editing ? dropTarget(id) : undefined,
      dropActive: editing && target === id,
      content: (
        <>
          {editing && (
            <Button
              size="sm"
              variant="ghost"
              disabled={editor.pending}
              onClick={() =>
                editor.change((current) => ({
                  fields: current.fields.map((field) =>
                    field.area === id ? { ...field, area: "main" } : field,
                  ),
                  tabs: current.tabs.filter((tab) => tab.id !== id),
                }))
              }
            >
              {t("removeTab")}
            </Button>
          )}
          {renderArea(id, "column")}
        </>
      ),
    }));
  const sidebarFields = renderArea("sidebar", stacked ? "column" : "aside");

  const main = (
    <>
      <IssueTitle title={issue.title} readOnly={readOnly} onPatch={onPatch} />
      {renderArea("main", "column")}
      {stacked && sidebarFields}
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
        extraTabs={extraTabs}
        builtInTabs={{
          comments: {
            content: renderArea("comments", "column"),
            dropTarget: editing ? dropTarget("comments") : undefined,
            dropActive: editing && target === "comments",
          },
          activity: {
            content: renderArea("activity", "column"),
            dropTarget: editing ? dropTarget("activity") : undefined,
            dropActive: editing && target === "activity",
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
      {sidebarFields && (
        <IssueSidebar
          issue={issue}
          data={data}
          defaultWidth={sidebarWidth}
          onPatch={onPatch}
        >
          {sidebarFields}
        </IssueSidebar>
      )}
    </div>
  );
}
