"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import type { IssueComposerData } from "@/features/issues/types";
import { issueFieldIcon } from "@/features/issues/widgets/model/field-icons";
import {
  type IssueLayoutField,
  type IssueWidgetBackground,
  type IssueWidgetSize,
  isIssueDivider,
  issueBaseField,
  issueLayoutFieldKind,
} from "@/features/issues/widgets/model/issue-layout";
import {
  hasOwnIssueCard,
  type IssueBannerWarning,
  type IssueBlockerView,
  type IssueListStyle,
  type IssueWidgetConfig,
  isIssueAddedField,
  isIssueCardWidget,
  isIssueCustomFieldWidget,
  isIssueRowWidget,
  isIssueSingleValueField,
  issueAddedKind,
  issueCustomFieldId,
  issueListStyle,
} from "@/features/issues/widgets/model/issue-widgets";
import type { DetailFieldKey } from "@/features/projects/detail-fields";
import { backgroundProps, type PartColor } from "@/features/widgets/appearance";
import appearanceStyles from "@/features/widgets/appearance.module.scss";
import { ShortcutsPausedContext } from "@/lib/shortcuts/useShortcut";
import type { IssueDetail } from "@/types";
import { IssueAttachments } from "../../detail/components/IssueAttachments";
import { IssueCustomFields } from "../../detail/components/IssueCustomFields";
import { IssueDescription } from "../../detail/components/IssueDescription";
import { IssueLabels } from "../../detail/components/IssueLabels";
import { IssueMeta } from "../../detail/components/IssueMeta";
import { IssuePlanning } from "../../detail/components/IssuePlanning";
import { IssueProperties } from "../../detail/components/IssueProperties";
import {
  IssueRelations,
  RelationCard,
} from "../../detail/components/IssueRelations";
import issueStyles from "../../detail/issueDetail.module.scss";
import { issueFieldName } from "../model/field-names";
import { IssueExtraWidget, issueWidgetViews } from "../tiles/IssueExtraWidget";
import { IssuePropertyCard } from "../tiles/IssuePropertyCard";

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
  /** The name and colours picked in the add panel. */
  title?: string;
  look?: PreviewLook;
  /** The content settings picked in the add panel (shape, figure …). */
  content?: IssueWidgetConfig;
}

/** The colours of a widget, as the add panel lets you pick them. */
export type PreviewLook = Partial<
  Record<
    | "accent"
    | "backgroundColor"
    | "gradientColor"
    | "titleColor"
    | "iconColor"
    | "textColor",
    PartColor
  >
>;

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
  title,
  look,
  content,
}: Props) {
  const t = useTranslations();
  const widgetText = useTranslations("issueWidgets");
  const name = issueFieldName(t, field, data.customFields);
  const property = issueLayoutFieldKind(field) === "property";
  const divider = isIssueDivider(field);
  const ownHead = field === "subIssues" || field === "relations";
  // As on the issue: a card is its own frame — a blocker card or banner,
  // and every other widget set to one (a single value in a group too).
  const cardView =
    !isIssueRowWidget(field) &&
    (!grouped || isIssueSingleValueField(field)) &&
    isIssueCardWidget(field, content);
  const plainCard = cardView && !hasOwnIssueCard(field);
  const bare = isIssueRowWidget(field) ? view !== "list" : cardView;
  const painted = background === "none" ? undefined : background;
  // A widget that draws its card itself, set to one in the add panel.
  const ownCard =
    content?.view === "card" ? { name: title || name } : undefined;

  function body() {
    if (divider)
      return (
        <div className={issueStyles.issueDivider}>
          <h4>{title || t("issueWidgets.sampleHeading")}</h4>
        </div>
      );
    if (isIssueAddedField(field)) return added();
    // The open issue's value: the field is the project's.
    if (isIssueCustomFieldWidget(field))
      return (
        <IssueCustomFields
          issue={issue}
          data={data}
          layout="aside"
          only={issueCustomFieldId(field)}
          onPatch={nothing}
        />
      );
    const base = issueBaseField(field);
    switch (base) {
      case "description":
        return (
          <IssueDescription
            issueId={issue.id}
            description={issue.description}
            data={data}
            readOnly
            onPatch={nothing}
            onRefresh={done}
            card={ownCard}
          />
        );
      case "subIssues":
      case "relations":
        return (
          <IssueRelations
            issue={sample}
            data={data}
            onRefresh={done}
            section={base}
            name={inTab ? undefined : title || name}
            inTab={inTab}
            card={!!ownCard}
            classic={issueListStyle(content) === "classic"}
          />
        );
      case "attachments":
        return (
          <IssueAttachments
            issueId={issue.id}
            attachments={issue.attachments}
            readOnly
            onRefresh={done}
            card={ownCard}
            foldable={false}
          />
        );
      case "labels":
        return (
          <IssueLabels
            issue={issue}
            data={data}
            layout="aside"
            onPatch={nothing}
            config={content}
            card={ownCard}
          />
        );
      case "project":
      case "creator":
      case "created":
      case "updated":
      case "updatedBy":
        return (
          <IssueMeta issue={issue} data={data} layout="aside" only={base} />
        );
      case "dueDate":
      case "storyPoints":
      case "estimateHours":
        return (
          <IssuePlanning
            issue={issue}
            layout="aside"
            visibleFields={new Set([base as DetailFieldKey])}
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
            visibleFields={new Set([base as DetailFieldKey])}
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
      ...issueWidgetViews[kind].sample?.(widgetText),
      ...content,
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
      className={`${issueStyles.issueLayoutField} ${appearanceStyles.accent}`}
      data-accent={look?.accent}
      data-title-color={look?.titleColor}
      data-icon-color={look?.iconColor}
      data-text-color={look?.textColor}
      {...backgroundProps(look, painted)}
      data-layout-field={field}
      data-layout-as={
        issueBaseField(field) !== field ? issueBaseField(field) : undefined
      }
      data-layout-kind={issueLayoutFieldKind(field)}
      data-size={size}
      data-bg={bare ? undefined : painted}
      data-card-bg={bare ? painted : undefined}
      data-widget-framed={
        (!(grouped && property) && !divider && !bare) || undefined
      }
      data-widget-card={plainCard || undefined}
      data-widget-headed={
        (!divider && !ownHead && !inTab && !bare) || undefined
      }
      data-widget-own-head={(ownHead && !inTab) || undefined}
      data-layout-tab-labeled={inTab ? field : undefined}
      data-layout-placement={grouped ? "group" : property ? "sidebar" : "main"}
    >
      {!divider && !ownHead && !inTab && !bare && (
        <header className={issueStyles.issueWidgetHead}>
          <Icon icon={issueFieldIcon(field, data.customFields)} width={13} />
          <span>{title || name}</span>
        </header>
      )}
      <div className={issueStyles.issueWidgetBody}>
        <ShortcutsPausedContext.Provider value>
          {plainCard && isIssueSingleValueField(field) ? (
            <IssuePropertyCard
              field={field}
              issue={issue}
              data={data}
              name={title || name}
              heroIcon={content?.heroIcon}
            >
              {body()}
            </IssuePropertyCard>
          ) : plainCard ? (
            <RelationCard
              tone="widget"
              icon={issueFieldIcon(field, data.customFields)}
              title={title || name}
            >
              <div className={issueStyles.widgetCardBody}>{body()}</div>
            </RelationCard>
          ) : (
            body()
          )}
        </ShortcutsPausedContext.Provider>
      </div>
    </div>
  );
}
