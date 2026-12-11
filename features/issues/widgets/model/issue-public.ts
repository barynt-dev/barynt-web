import {
  type IssueBuiltinField,
  type IssueLayout,
  type IssueLayoutField,
  issueBaseField,
} from "./issue-layout";
import type { IssueWidgetConfig } from "./issue-widgets";
import { isIssueCustomFieldWidget, issueCustomFieldId } from "./issue-widgets";

/**
 * Which widgets the public page of a shared issue shows. Each widget has a
 * switch for it in its settings (`config.public`); unset, these are on and
 * the rest is off — what a person outside needs to follow the issue, and
 * nothing a team might keep to itself (labels, planning, custom fields).
 */
export const PUBLIC_BY_DEFAULT: ReadonlySet<IssueBuiltinField> = new Set([
  "title",
  "description",
  "assignee",
  "status",
  "type",
  "priority",
  "project",
  "creator",
  "created",
  "updated",
  "comments",
]);

/** What the public page can show at all; other widgets have no switch. */
const PUBLIC_CAPABLE: ReadonlySet<IssueBuiltinField> = new Set([
  ...PUBLIC_BY_DEFAULT,
  "labels",
  "dueDate",
  "storyPoints",
  "estimateHours",
]);

/** Whether a widget can be on the public page (and so has the switch). */
export function canBePublic(field: IssueLayoutField): boolean {
  if (isIssueCustomFieldWidget(field)) return true;
  return PUBLIC_CAPABLE.has(issueBaseField(field) as IssueBuiltinField);
}

/** Whether a widget is on the public page: its switch, or the default. */
export function isWidgetPublic(
  field: IssueLayoutField,
  config: IssueWidgetConfig | undefined,
): boolean {
  if (!canBePublic(field)) return false;
  if (config?.public !== undefined) return config.public;
  return PUBLIC_BY_DEFAULT.has(issueBaseField(field) as IssueBuiltinField);
}

export interface PublicIssueFields {
  builtins: Set<IssueBuiltinField>;
  /** Custom fields by id, in the layout's order. */
  customFields: string[];
}

/**
 * What a layout puts on the public page. A field counts once any of its
 * widgets is public (a second description is the same value).
 */
export function publicIssueFields(layout: IssueLayout): PublicIssueFields {
  const builtins = new Set<IssueBuiltinField>();
  const customFields: string[] = [];
  for (const { field, config } of layout.fields) {
    if (!isWidgetPublic(field, config)) continue;
    if (isIssueCustomFieldWidget(field)) {
      const id = issueCustomFieldId(field);
      if (!customFields.includes(id)) customFields.push(id);
    } else builtins.add(issueBaseField(field) as IssueBuiltinField);
  }
  return { builtins, customFields };
}
