import type { IssueLayoutField } from "./issue-layout";

/** Each field's icon: widget headers, tabs and section headings. */
export const FIELD_ICONS: Record<IssueLayoutField, string> = {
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
  description: "lucide:align-left",
  subIssues: "lucide:list-tree",
  relations: "lucide:link",
  attachments: "lucide:paperclip",
  comments: "lucide:message-square",
  activity: "lucide:history",
};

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
