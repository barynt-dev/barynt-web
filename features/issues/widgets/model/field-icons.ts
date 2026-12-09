import type { CustomFieldType, FieldDefinition } from "@/lib/custom-fields";
// Types only: `issue-layout` reads the icons below while it loads.
import type { IssueBuiltinField, IssueLayoutField } from "./issue-layout";
import {
  ISSUE_ADDED_WIDGETS,
  isIssueAddedField,
  isIssueCustomFieldWidget,
  issueAddedKind,
  issueCustomFieldId,
} from "./issue-widgets";

/** Each field's icon: widget headers, tabs and section headings. */
/** The classic sidebar still heads its origin and times as "details". */
export const FIELD_ICONS: Record<IssueBuiltinField | "details", string> = {
  title: "lucide:heading",
  type: "lucide:shapes",
  status: "lucide:circle-dot",
  priority: "lucide:flag",
  assignee: "lucide:user",
  dueDate: "lucide:calendar",
  storyPoints: "lucide:hash",
  estimateHours: "lucide:clock",
  labels: "lucide:tag",
  details: "lucide:info",
  project: "lucide:folder",
  creator: "lucide:user-pen",
  created: "lucide:calendar-plus",
  updated: "lucide:history",
  updatedBy: "lucide:user-round-pen",
  description: "lucide:align-left",
  subIssues: "lucide:list-tree",
  relations: "lucide:link",
  attachments: "lucide:paperclip",
  comments: "lucide:message-square",
  activity: "lucide:history",
};

export const DIVIDER_ICON = "lucide:minus";

/** A custom field without a symbol of its own shows its type's. */
export const CUSTOM_FIELD_TYPE_ICONS: Record<CustomFieldType, string> = {
  TEXT: "lucide:type",
  NUMBER: "lucide:hash",
  DATE: "lucide:calendar",
  SELECT: "lucide:list",
  MULTI_SELECT: "lucide:list-checks",
  CHECKBOX: "lucide:square-check",
  URL: "lucide:link",
  USER: "lucide:user-round",
};
export const CUSTOM_FIELD_ICON = "lucide:text-cursor-input";

/** The workspace's custom field behind a widget, if it still exists. */
export function issueCustomFieldOf(
  field: IssueLayoutField,
  customFields: readonly FieldDefinition[] | undefined,
): FieldDefinition | undefined {
  if (!isIssueCustomFieldWidget(field)) return;
  const id = issueCustomFieldId(field);
  return customFields?.find((each) => each.id === id);
}

/** `customFields`: the workspace's, for a custom field's own symbol. */
export function issueFieldIcon(
  field: IssueLayoutField,
  customFields?: readonly FieldDefinition[],
): string {
  if (isIssueCustomFieldWidget(field)) {
    const custom = issueCustomFieldOf(field, customFields);
    return (
      custom?.icon ??
      (custom ? CUSTOM_FIELD_TYPE_ICONS[custom.type] : CUSTOM_FIELD_ICON)
    );
  }
  if (isIssueAddedField(field))
    return ISSUE_ADDED_WIDGETS[issueAddedKind(field)].icon;
  // Whatever else has no icon of its own was added as a divider.
  const own: Partial<Record<IssueLayoutField, string>> = FIELD_ICONS;
  // A further description is `description-2`: the icon of the first.
  return (
    own[field] ??
    own[field.replace(/-([2-9]|[1-9]\d)$/, "") as IssueLayoutField] ??
    DIVIDER_ICON
  );
}

/** What a property group can carry in front of its title — a fixed set, so
 *  every one is a literal the icon bundle picks up. */
export const ISSUE_GROUP_ICONS = [
  "lucide:layers",
  "lucide:info",
  "lucide:list-checks",
  "lucide:calendar",
  "lucide:clock",
  "lucide:user",
  "lucide:users",
  "lucide:tag",
  "lucide:flag",
  "lucide:target",
  "lucide:zap",
  "lucide:rocket",
  "lucide:bug",
  "lucide:star",
  "lucide:shield",
  "lucide:bookmark",
  "lucide:text-cursor-input",
] as const;
export type IssueGroupIcon = (typeof ISSUE_GROUP_ICONS)[number];
