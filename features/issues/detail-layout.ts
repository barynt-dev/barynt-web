import { z } from "zod";
import { DETAIL_FIELD_KEYS } from "@/features/projects/detail-fields";

export const ISSUE_LAYOUT_FIELDS = [...DETAIL_FIELD_KEYS, "details"] as const;
export type IssueLayoutField = (typeof ISSUE_LAYOUT_FIELDS)[number];

const BUILT_IN_AREAS = [
  "main",
  "sidebar",
  "comments",
  "activity",
  "hidden",
] as const;

const tabId = z.string().regex(/^tab-[a-z0-9-]{1,48}$/);
const fieldSchema = z.object({
  key: z.enum(ISSUE_LAYOUT_FIELDS),
  area: z.union([z.enum(BUILT_IN_AREAS), tabId]),
});

export const issueDetailLayoutSchema = z
  .object({
    fields: z
      .array(fieldSchema)
      .min(DETAIL_FIELD_KEYS.length)
      .max(ISSUE_LAYOUT_FIELDS.length),
    tabs: z
      .array(z.object({ id: tabId, title: z.string().trim().min(1).max(40) }))
      .max(8),
  })
  .refine(({ fields, tabs }) => {
    const ids = new Set(tabs.map(({ id }) => id));
    const areas = new Set<string>([...ids, ...BUILT_IN_AREAS]);
    return (
      ids.size === tabs.length &&
      new Set(fields.map(({ key }) => key)).size === fields.length &&
      DETAIL_FIELD_KEYS.every((key) =>
        fields.some((field) => field.key === key),
      ) &&
      fields.every(({ area }) => areas.has(area))
    );
  })
  .transform((layout) =>
    layout.fields.some(({ key }) => key === "details")
      ? layout
      : {
          ...layout,
          fields: [
            ...layout.fields,
            { key: "details" as const, area: "sidebar" },
          ],
        },
  );

export type IssueDetailArrangement = z.infer<typeof issueDetailLayoutSchema>;

export const DEFAULT_ISSUE_DETAIL_ARRANGEMENT: IssueDetailArrangement = {
  fields: [
    ...(["description", "relations", "attachments"] as const).map((key) => ({
      key,
      area: "main",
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
        "details",
      ] as const
    ).map((key) => ({ key, area: "sidebar" })),
  ],
  tabs: [],
};

export function placeIssueField(
  layout: IssueDetailArrangement,
  key: IssueLayoutField,
  area: string,
  before?: IssueLayoutField,
): IssueDetailArrangement {
  if (key === before) return layout;
  const fields = layout.fields.filter((field) => field.key !== key);
  const index = fields.findIndex(
    (field) => field.key === before && field.area === area,
  );
  fields.splice(index < 0 ? fields.length : index, 0, { key, area });
  return { ...layout, fields };
}
