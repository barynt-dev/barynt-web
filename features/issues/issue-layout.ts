import { z } from "zod";
import {
  DETAIL_FIELD_KEYS,
  type DetailFieldKey,
} from "@/features/projects/detail-fields";

export const DISCUSSION_FIELDS = ["comments", "activity"] as const;
export type DiscussionField = (typeof DISCUSSION_FIELDS)[number];

export const ISSUE_LAYOUT_FIELDS = [
  ...DETAIL_FIELD_KEYS,
  "subIssues",
  "details",
  ...DISCUSSION_FIELDS,
] as const;
export type IssueLayoutField = (typeof ISSUE_LAYOUT_FIELDS)[number];
export type IssueLayoutTab = DiscussionField | `tab:${IssueLayoutField}`;

export const ISSUE_LAYOUT_REGIONS = [
  "main",
  "sidebar",
  ...DISCUSSION_FIELDS,
  ...ISSUE_LAYOUT_FIELDS.map((field) => `tab:${field}` as const),
] as const;
export type IssueLayoutRegion = (typeof ISSUE_LAYOUT_REGIONS)[number];

const DEFAULT_DISCUSSION_FIELDS = DISCUSSION_FIELDS.map((field) => ({
  field,
  region: field,
}));

export function isDiscussionField(field: string): field is DiscussionField {
  return field === "comments" || field === "activity";
}

export function isIssueLayoutTab(
  region: IssueLayoutRegion,
): region is IssueLayoutTab {
  return region !== "main" && region !== "sidebar";
}

export function issueLayoutTabs(layout: IssueLayout): IssueLayoutTab[] {
  const tabs = new Set<IssueLayoutTab>(DISCUSSION_FIELDS);
  for (const { region } of layout.fields) {
    if (isIssueLayoutTab(region)) tabs.add(region);
  }
  return [...tabs];
}

export function issueLayoutTabMessage(tab: IssueLayoutTab) {
  const key = ISSUE_LAYOUT_FIELDS.find((field) => `tab:${field}` === tab);
  return issueLayoutFieldMessage(
    key ?? (tab === "activity" ? "activity" : "comments"),
  );
}

export const issueLayoutSchema = z
  .object({
    fields: z
      .array(
        z.object({
          field: z.enum(ISSUE_LAYOUT_FIELDS),
          region: z.enum(ISSUE_LAYOUT_REGIONS),
        }),
      )
      .max(ISSUE_LAYOUT_FIELDS.length),
  })
  .refine(
    ({ fields }) =>
      new Set(fields.map(({ field }) => field)).size === fields.length,
  )
  .transform(({ fields }) => ({
    fields: [
      ...fields,
      ...DEFAULT_DISCUSSION_FIELDS.filter(
        (entry) => !fields.some(({ field }) => field === entry.field),
      ),
    ],
  }));

export type IssueLayout = z.infer<typeof issueLayoutSchema>;

export const DEFAULT_ISSUE_LAYOUT: IssueLayout = {
  fields: [
    ...(["description", "subIssues", "relations", "attachments"] as const).map(
      (field) => ({
        field,
        region: "main" as const,
      }),
    ),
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
        "details",
      ] as const
    ).map((field) => ({ field, region: "sidebar" as const })),
    ...DEFAULT_DISCUSSION_FIELDS,
  ],
};

export function isIssueLayoutFieldVisible(
  field: IssueLayoutField,
  visibleFields: ReadonlySet<DetailFieldKey>,
): boolean {
  return (
    field === "details" ||
    isDiscussionField(field) ||
    visibleFields.has(field === "subIssues" ? "relations" : field)
  );
}

export function issueLayoutFieldMessage(field: IssueLayoutField) {
  if (field === "comments") return "comments.title";
  if (field === "activity") return "issueActivity.title";
  if (field === "subIssues") return "relations.subIssues";
  if (field === "relations" || field === "attachments")
    return `${field}.title` as const;
  return `fields.${field}` as const;
}

export function moveIssueLayoutField(
  layout: IssueLayout,
  field: IssueLayoutField,
  region: IssueLayoutRegion,
  before?: IssueLayoutField,
): IssueLayout {
  if (field === before) return layout;
  const fields = layout.fields.filter((entry) => entry.field !== field);
  const insert = fields.findIndex(
    (entry) => entry.field === before && entry.region === region,
  );
  fields.splice(insert >= 0 ? insert : fields.length, 0, { field, region });
  return { fields };
}

export function sameIssueLayout(a: IssueLayout, b: IssueLayout): boolean {
  const aTabs = issueLayoutTabs(a);
  const bTabs = issueLayoutTabs(b);
  if (aTabs.join(",") !== bTabs.join(",")) return false;
  return (["main", "sidebar", ...aTabs] as const).every((region) => {
    const fields = (layout: IssueLayout) =>
      layout.fields
        .filter((entry) => entry.region === region)
        .map(({ field }) => field);
    return fields(a).join(",") === fields(b).join(",");
  });
}
