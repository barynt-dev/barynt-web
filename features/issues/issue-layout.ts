import { z } from "zod";
import {
  DETAIL_FIELD_KEYS,
  type DetailFieldKey,
} from "@/features/projects/detail-fields";

export const ISSUE_LAYOUT_FIELDS = [
  ...DETAIL_FIELD_KEYS,
  "subIssues",
  "details",
] as const;
export const ISSUE_LAYOUT_REGIONS = [
  "main",
  "sidebar",
  "comments",
  "activity",
] as const;

export type IssueLayoutField = (typeof ISSUE_LAYOUT_FIELDS)[number];
export type IssueLayoutRegion = (typeof ISSUE_LAYOUT_REGIONS)[number];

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
  );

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
  ],
};

export function isIssueLayoutFieldVisible(
  field: IssueLayoutField,
  visibleFields: ReadonlySet<DetailFieldKey>,
): boolean {
  return (
    field === "details" ||
    visibleFields.has(field === "subIssues" ? "relations" : field)
  );
}

export function issueLayoutFieldMessage(field: IssueLayoutField) {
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
  return ISSUE_LAYOUT_REGIONS.every((region) => {
    const fields = (layout: IssueLayout) =>
      layout.fields
        .filter((entry) => entry.region === region)
        .map(({ field }) => field);
    return fields(a).join(",") === fields(b).join(",");
  });
}
