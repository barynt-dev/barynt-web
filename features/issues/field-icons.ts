// Types only: `issue-layout` reads the icons below while it loads.
import type { IssueBuiltinField, IssueLayoutField } from "./issue-layout";
import {
  type IssueCustomKind,
  type IssueInsight,
  isIssueAddedField,
  issueAddedKind,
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

export const ADDED_ICONS: Record<IssueInsight | IssueCustomKind, string> = {
  blockers: "lucide:octagon-alert",
  parent: "lucide:corner-left-up",
  progress: "lucide:chart-pie",
  countdown: "lucide:hourglass",
  statusTime: "lucide:timer",
  people: "lucide:users",
  family: "lucide:git-fork",
  notice: "lucide:message-square-warning",
  note: "lucide:sticky-note",
  issues: "lucide:list",
  links: "lucide:link-2",
  embed: "lucide:app-window",
  kpi: "lucide:gauge",
};

export function issueFieldIcon(field: IssueLayoutField): string {
  if (isIssueAddedField(field)) return ADDED_ICONS[issueAddedKind(field)];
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
] as const;
export type IssueGroupIcon = (typeof ISSUE_GROUP_ICONS)[number];
