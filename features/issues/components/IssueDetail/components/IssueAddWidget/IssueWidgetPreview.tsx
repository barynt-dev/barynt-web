"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import widgetStyles from "@/features/dashboard/components/Widget/widget.module.scss";
import { issueFieldIcon } from "@/features/issues/field-icons";
import {
  type IssueLayoutField,
  type IssueWidgetBackground,
  type IssueWidgetSize,
  isIssueDivider,
  issueLayoutFieldKind,
  issueLayoutFieldMessage,
} from "@/features/issues/issue-layout";
import {
  type IssueBannerWarning,
  type IssueBlockerView,
  type IssueListStyle,
  type IssueWidgetConfig,
  isIssueAddedField,
  isIssueRowWidget,
  issueAddedKind,
} from "@/features/issues/issue-widgets";
import type { IssueComposerData } from "@/features/issues/types";
import { ShortcutsPausedContext } from "@/lib/shortcuts/useShortcut";
import type { IssueDetail } from "@/types";
import issueStyles from "../../issueDetail.module.scss";
import { IssueAttachments } from "../IssueAttachments";
import { IssueDescription } from "../IssueDescription";
import { IssueExtraWidget } from "../IssueExtraWidget/IssueExtraWidget";
import { IssueLabels } from "../IssueLabels";
import { IssueMeta } from "../IssueMeta";
import { IssuePlanning } from "../IssuePlanning";
import { IssueProperties } from "../IssueProperties";
import { IssueRelations } from "../IssueRelations";

interface Props {
  field: IssueLayoutField;
  size: IssueWidgetSize;
  /** The open issue, for fields it brings back. */
  issue: IssueDetail;
  /** A filled one, for added widgets. */
  sample: IssueDetail;
  data: IssueComposerData;
  /** Inside a property group the group frames it. */
  grouped?: boolean;
  /** Under a tab, which names it already. */
  inTab?: boolean;
  /** How the blockers show, and on what. */
  view?: IssueBlockerView;
  warn?: IssueBannerWarning;
  listStyle?: IssueListStyle;
  background?: IssueWidgetBackground;
}

const nothing = () => {};
const done = async () => {};

/** One widget as the issue draws it, for the gallery. Always `inert`. */
export function IssueWidgetPreview({
  field,
  size,
  issue,
  sample,
  data,
  grouped,
  inTab,
  view,
  warn,
  listStyle,
  background,
}: Props) {
  const t = useTranslations();
  const name = t(issueLayoutFieldMessage(field));
  const property = issueLayoutFieldKind(field) === "property";
  const divider = isIssueDivider(field);
  const ownHead = field === "subIssues" || field === "relations";
  // As on the issue: a blocker card or banner is its own frame.
  const bare = isIssueRowWidget(field) && view !== "list";
  const painted = background === "none" ? undefined : background;

  function body() {
    if (divider)
      return (
        <div className={issueStyles.issueDivider}>
          <h4>{t("issueWidgets.sampleHeading")}</h4>
        </div>
      );
    if (isIssueAddedField(field)) return added();
    switch (field) {
      case "description":
        return (
          <IssueDescription
            issueId={issue.id}
            description={issue.description}
            data={data}
            readOnly
            onPatch={nothing}
            onRefresh={done}
          />
        );
      case "subIssues":
      case "relations":
        return (
          <IssueRelations
            issue={sample}
            data={data}
            onRefresh={done}
            section={field}
            name={inTab ? undefined : name}
            inTab={inTab}
          />
        );
      case "attachments":
        return (
          <IssueAttachments
            issueId={issue.id}
            attachments={issue.attachments}
            readOnly
            onRefresh={done}
          />
        );
      case "labels":
        return (
          <IssueLabels
            issue={issue}
            data={data}
            layout="aside"
            onPatch={nothing}
          />
        );
      case "project":
      case "creator":
      case "created":
      case "updated":
      case "updatedBy":
        return (
          <IssueMeta issue={issue} data={data} layout="aside" only={field} />
        );
      case "dueDate":
      case "storyPoints":
      case "estimateHours":
        return (
          <IssuePlanning
            issue={issue}
            layout="aside"
            visibleFields={new Set([field])}
            onPatch={nothing}
          />
        );
      case "type":
      case "status":
      case "priority":
      case "assignee":
        return (
          <IssueProperties
            issue={issue}
            data={data}
            layout="aside"
            visibleFields={new Set([field])}
            onPatch={nothing}
          />
        );
    }
  }

  function added() {
    if (!isIssueAddedField(field)) return null;
    const kind = issueAddedKind(field);
    // Nothing is loaded from elsewhere for a preview.
    if (kind === "embed")
      return (
        <div className={issueStyles.issuePreviewEmbed}>
          <Icon icon="lucide:app-window" width={22} />
        </div>
      );
    const config: IssueWidgetConfig = {
      view,
      warn,
      ...(listStyle === "classic" && view !== "banner" && { list: listStyle }),
      ...(kind === "notice"
        ? {
            headline: t("issueWidgets.sampleNoticeHeadline"),
            text: t("issueWidgets.sampleNoticeText"),
          }
        : { text: t("issueWidgets.sampleNote") }),
      links: ["sampleLink_1", "sampleLink_2"].map((key) => ({
        label: t(`issueWidgets.${key as "sampleLink_1"}`),
        url: "https://example.com/",
      })),
    };
    return (
      <IssueExtraWidget
        field={field}
        config={config}
        issue={sample}
        data={data}
        preview={{
          list: { rows: sample.children.slice(0, 3), total: 8 },
          number: 12,
        }}
      />
    );
  }

  return (
    <div
      className={`${issueStyles.issueLayoutField} ${widgetStyles.accent}`}
      data-layout-field={field}
      data-layout-kind={issueLayoutFieldKind(field)}
      data-size={size}
      data-bg={bare ? undefined : painted}
      data-card-bg={bare ? painted : undefined}
      data-widget-framed={(!grouped && !divider && !bare) || undefined}
      data-widget-headed={
        (!divider && !ownHead && !inTab && !bare) || undefined
      }
      data-widget-own-head={(ownHead && !inTab) || undefined}
      data-layout-tab-labeled={inTab ? field : undefined}
      data-layout-placement={grouped ? "group" : property ? "sidebar" : "main"}
    >
      {!divider && !ownHead && !inTab && !bare && (
        <header className={issueStyles.issueWidgetHead}>
          <Icon icon={issueFieldIcon(field)} width={13} />
          <span>{name}</span>
        </header>
      )}
      <div className={issueStyles.issueWidgetBody}>
        <ShortcutsPausedContext.Provider value>
          {body()}
        </ShortcutsPausedContext.Provider>
      </div>
    </div>
  );
}
