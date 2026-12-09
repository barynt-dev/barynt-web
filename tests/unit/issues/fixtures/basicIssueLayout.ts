import {
  ISSUE_META_FIELDS,
  type IssueLayout,
} from "@/features/issues/widgets/model/issue-layout";

/**
 * A plain layout to arrange in tests: every field once, no groups, no
 * looks — the standard layout before it got its own design. Tests that
 * move, group or restore widgets start from this, so they don't depend on
 * how the shipped default looks.
 */
export const BASIC_ISSUE_LAYOUT: IssueLayout = {
  fields: [
    { field: "title", region: "main" },
    { field: "description", region: "main" },
    { field: "parent", region: "main", config: { view: "banner" } },
    ...(["subIssues", "relations", "attachments"] as const).map((field) => ({
      field,
      region: "main" as const,
    })),
    ...(
      [
        "type",
        "status",
        "priority",
        "assignee",
        "dueDate",
        "storyPoints",
        "estimateHours",
        "labels",
        ...ISSUE_META_FIELDS,
      ] as const
    ).map((field) => ({ field, region: "sidebar" as const })),
    { field: "comments", region: "comments" },
    { field: "activity", region: "activity" },
  ],
};
