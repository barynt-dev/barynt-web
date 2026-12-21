import type { IssueComposerData } from "@/features/issues/types";
import {
  type IssueLayoutField,
  isIssueDivider,
  issueBaseField,
} from "@/features/issues/widgets/model/issue-layout";
import {
  type IssueWidgetConfig,
  type IssueWidgetShow,
  isIssueAddedField,
  isIssueCustomFieldWidget,
  issueAddedKind,
  issueCustomFieldId,
} from "@/features/issues/widgets/model/issue-widgets";
import { isEmptyDoc } from "@/lib/richtext/doc";
import { isClosedCategory } from "@/lib/status-category";
import { isNoPriority } from "@/lib/workflow-values";
import type { IssueDetail } from "@/types";

const isClosed = (data: IssueComposerData, id: string) =>
  isClosedCategory(data.statuses.find((status) => status.id === id)?.category);

/** Whether the widget would be left out of the page for want of content. */
export function hasNothingToShow(
  kind: ReturnType<typeof issueAddedKind>,
  issue: IssueDetail,
  data: IssueComposerData,
  config: IssueWidgetConfig | undefined,
): boolean {
  switch (kind) {
    case "blockers":
      return !issue.relations.some(
        (relation) =>
          relation.type === "BLOCKS" && !isClosed(data, relation.issue.status),
      );
    case "parent":
      return !issue.parent;
    case "links":
      return !config?.links?.length;
    case "progress":
      return issue.children.length === 0;
    case "countdown":
      return issue.dueDate === null;
    default:
      return false;
  }
}

/**
 * Whether a widget has something to show on this issue — the "is not empty"
 * of the filter. What every issue has (its type, status, dates, project)
 * always counts as there.
 */
export function issueFieldPresent(
  field: IssueLayoutField,
  issue: IssueDetail,
  data: IssueComposerData,
  config?: IssueWidgetConfig,
): boolean {
  if (isIssueDivider(field)) return true;
  if (isIssueAddedField(field))
    return !hasNothingToShow(issueAddedKind(field), issue, data, config);
  if (isIssueCustomFieldWidget(field)) {
    const value = issue.fieldValues[issueCustomFieldId(field)];
    // An empty list of choices is no value either.
    return value != null && !(Array.isArray(value) && value.length === 0);
  }
  switch (issueBaseField(field)) {
    case "description":
      return !isEmptyDoc(issue.description);
    case "labels":
      return issue.labels.length > 0;
    case "assignee":
      return !!issue.assignee;
    case "priority":
      return !isNoPriority(issue.priority);
    case "dueDate":
      return issue.dueDate !== null;
    case "storyPoints":
      return issue.storyPoints != null;
    case "estimateHours":
      return issue.estimateHours != null;
    case "attachments":
      return issue.attachments.length > 0;
    case "subIssues":
      return issue.children.length > 0;
    case "relations":
      return issue.relations.length > 0;
    case "comments":
      return issue.comments.length > 0;
    case "activity":
      return issue.activity.length > 0;
    case "updatedBy":
      return issue.activity.some(
        (entry) =>
          !entry.action.startsWith("issue.comment.") &&
          entry.action !== "issue.created",
      );
    default:
      return true;
  }
}

/** Whether a widget shows, by its own rule: always unless it asks for
 *  something to show — or for nothing. */
export function issueWidgetShown(
  show: IssueWidgetShow | undefined,
  present: boolean,
): boolean {
  return !show || (show === "filled" ? present : !present);
}
