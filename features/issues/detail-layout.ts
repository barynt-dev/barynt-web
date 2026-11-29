import { z } from "zod";
import { DETAIL_FIELD_KEYS } from "@/features/projects/detail-fields";

const tabId = z.string().regex(/^tab-[a-z0-9-]{1,48}$/);
const fieldSchema = z.object({
  key: z.enum(DETAIL_FIELD_KEYS),
  area: z.union([z.enum(["main", "sidebar"]), tabId]),
});

export const issueDetailLayoutSchema = z
  .object({
    fields: z.array(fieldSchema).length(DETAIL_FIELD_KEYS.length),
    tabs: z
      .array(z.object({ id: tabId, title: z.string().trim().min(1).max(40) }))
      .max(8),
  })
  .refine(({ fields, tabs }) => {
    const ids = new Set(tabs.map(({ id }) => id));
    return (
      ids.size === tabs.length &&
      new Set(fields.map(({ key }) => key)).size === DETAIL_FIELD_KEYS.length &&
      fields.every(
        ({ area }) => area === "main" || area === "sidebar" || ids.has(area),
      )
    );
  });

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
      ] as const
    ).map((key) => ({ key, area: "sidebar" })),
  ],
  tabs: [],
};
