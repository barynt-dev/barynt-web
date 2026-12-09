import type { FieldDefinition } from "@/lib/custom-fields";
import { issueCustomFieldOf } from "./field-icons";
import {
  type IssueLayoutField,
  type IssueLayoutTab,
  issueLayoutFieldMessage,
  issueLayoutTabField,
} from "./issue-layout";

/** The root `useTranslations()`, as far as names need it. */
type Translate = (key: ReturnType<typeof issueLayoutFieldMessage>) => string;

/**
 * What a widget is called: a custom field by its own name, every other
 * field by its message. `customFields` are the workspace's.
 */
export function issueFieldName(
  t: Translate,
  field: IssueLayoutField,
  customFields?: readonly FieldDefinition[],
): string {
  return (
    issueCustomFieldOf(field, customFields)?.name ??
    t(issueLayoutFieldMessage(field))
  );
}

/** A tab's name while it has none of its own: its field's. */
export function issueTabFieldName(
  t: Translate,
  tab: IssueLayoutTab,
  customFields?: readonly FieldDefinition[],
): string {
  return issueFieldName(t, issueLayoutTabField(tab), customFields);
}
