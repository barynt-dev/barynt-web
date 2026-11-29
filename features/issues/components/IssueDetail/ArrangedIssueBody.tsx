"use client";

import type { IssueDetailArrangement } from "@/features/issues/detail-layout";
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
import styles from "./issueDetail.module.scss";
import type { IssueDetailLayout } from "./types";

interface ArrangedIssueBodyProps {
  arrangement: IssueDetailArrangement;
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
  const readOnly = !issue.access.canEdit;

  function renderField(key: DetailFieldKey, layout: IssueDetailLayout) {
    switch (key) {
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

  const fields = arrangement.fields.filter(({ key }) => visibleFields.has(key));
  const renderArea = (area: string, layout: IssueDetailLayout) =>
    fields
      .filter((field) => field.area === area)
      .map(({ key }) => <div key={key}>{renderField(key, layout)}</div>);
  const extraTabs = arrangement.tabs
    .filter(({ id }) => fields.some(({ area }) => area === id))
    .map(({ id, title }) => ({
      id,
      title,
      content: (
        <div className={styles.arrangedFields}>{renderArea(id, "column")}</div>
      ),
    }));
  const sidebarFields = renderArea("sidebar", stacked ? "column" : "aside");

  const main = (
    <>
      <IssueTitle title={issue.title} readOnly={readOnly} onPatch={onPatch} />
      {renderArea("main", "column")}
      {stacked && (
        <>
          {sidebarFields}
          <IssueMeta issue={issue} data={data} layout="column" />
        </>
      )}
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
      <IssueSidebar
        issue={issue}
        data={data}
        defaultWidth={sidebarWidth}
        onPatch={onPatch}
      >
        <div className={styles.arrangedFields}>
          {sidebarFields}
          {sidebarFields.length > 0 && <div className={styles.divider} />}
          <IssueMeta issue={issue} data={data} layout="aside" />
        </div>
      </IssueSidebar>
    </div>
  );
}
