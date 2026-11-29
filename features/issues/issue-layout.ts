import { z } from "zod";
import {
  DETAIL_FIELD_KEYS,
  type DetailFieldKey,
} from "@/features/projects/detail-fields";

export const DISCUSSION_FIELDS = ["comments", "activity"] as const;
export type DiscussionField = (typeof DISCUSSION_FIELDS)[number];

export const ISSUE_LAYOUT_FIELDS = [
  "title",
  ...DETAIL_FIELD_KEYS,
  "subIssues",
  "details",
  ...DISCUSSION_FIELDS,
] as const;
export type IssueLayoutField = (typeof ISSUE_LAYOUT_FIELDS)[number];
export type IssueLayoutTab =
  | DiscussionField
  | `tab:${IssueLayoutField}`
  | `tab:${IssueLayoutField}:${number}`;
export type IssueLayoutRegion = "main" | "sidebar" | IssueLayoutTab;

function isTabId(value: unknown): value is IssueLayoutTab {
  if (typeof value !== "string") return false;
  if (isDiscussionField(value)) return true;
  const [prefix, field, suffix, ...rest] = value.split(":");
  return (
    prefix === "tab" &&
    rest.length === 0 &&
    ISSUE_LAYOUT_FIELDS.some((key) => key === field) &&
    (suffix === undefined || /^[1-9]\d?$/.test(suffix))
  );
}

export function isIssueLayoutRegion(
  value: unknown,
): value is IssueLayoutRegion {
  return value === "main" || value === "sidebar" || isTabId(value);
}

const DEFAULT_TITLE_FIELD = { field: "title", region: "main" } as const;
const DEFAULT_DISCUSSION_FIELDS = DISCUSSION_FIELDS.map((field) => ({
  field,
  region: field,
}));

export function isDiscussionField(field: string): field is DiscussionField {
  return field === "comments" || field === "activity";
}

export function isProtectedIssueLayoutField(
  field: IssueLayoutField,
): field is "title" | DiscussionField {
  return field === "title" || isDiscussionField(field);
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
  const order = layout.tabOrder?.filter((tab) => tabs.has(tab)) ?? [];
  return [...new Set([...order, ...tabs])];
}

export function issueLayoutTabMessage(tab: IssueLayoutTab) {
  const [, field] = tab.split(":");
  const key = ISSUE_LAYOUT_FIELDS.find((key) => key === field);
  return issueLayoutFieldMessage(
    key ?? (tab === "activity" ? "activity" : "comments"),
  );
}

export function nextIssueLayoutTab(
  layout: IssueLayout,
  field: IssueLayoutField,
): IssueLayoutTab {
  const taken = new Set(issueLayoutTabs(layout));
  let index = isDiscussionField(field) ? 2 : 1;
  let tab: IssueLayoutTab =
    index === 1 ? `tab:${field}` : `tab:${field}:${index}`;
  while (taken.has(tab)) {
    index += 1;
    tab = `tab:${field}:${index}`;
  }
  return tab;
}

export const issueLayoutSchema = z
  .object({
    fields: z
      .array(
        z.object({
          field: z.enum(ISSUE_LAYOUT_FIELDS),
          region: z.custom<IssueLayoutRegion>(isIssueLayoutRegion),
        }),
      )
      .max(ISSUE_LAYOUT_FIELDS.length),
    tabOrder: z
      .array(z.custom<IssueLayoutTab>(isTabId))
      .max(ISSUE_LAYOUT_FIELDS.length + DISCUSSION_FIELDS.length)
      .optional(),
  })
  .refine(
    ({ fields }) =>
      new Set(fields.map(({ field }) => field)).size === fields.length,
  )
  .transform(({ fields, tabOrder }) => ({
    ...(tabOrder && { tabOrder: [...new Set(tabOrder)] }),
    fields: [
      ...(!fields.some(({ field }) => field === "title")
        ? [DEFAULT_TITLE_FIELD]
        : []),
      ...fields,
      ...DEFAULT_DISCUSSION_FIELDS.filter(
        (entry) => !fields.some(({ field }) => field === entry.field),
      ),
    ],
  }));

export type IssueLayout = z.infer<typeof issueLayoutSchema>;

export const DEFAULT_ISSUE_LAYOUT: IssueLayout = {
  fields: [
    DEFAULT_TITLE_FIELD,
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
    isProtectedIssueLayoutField(field) ||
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
  return { ...layout, fields, tabOrder: issueLayoutTabs(layout) };
}

export function moveIssueTabFields(
  layout: IssueLayout,
  tab: IssueLayoutTab,
  region: Exclude<IssueLayoutRegion, IssueLayoutTab>,
  before?: IssueLayoutField,
): IssueLayout {
  const moved = layout.fields.filter((field) => field.region === tab);
  if (!moved.length) return layout;
  const fields = layout.fields.filter((field) => field.region !== tab);
  const insert = fields.findIndex(
    (field) => field.region === region && field.field === before,
  );
  fields.splice(
    insert < 0 ? fields.length : insert,
    0,
    ...moved.map((field) => ({ ...field, region })),
  );
  return { ...layout, fields };
}

export function moveIssueLayoutTab(
  layout: IssueLayout,
  tab: IssueLayoutTab,
  before?: IssueLayoutTab,
): IssueLayout {
  const tabs = issueLayoutTabs(layout);
  if (
    tab === before ||
    !tabs.includes(tab) ||
    (before && !tabs.includes(before))
  )
    return layout;
  const tabOrder = tabs.filter((id) => id !== tab);
  tabOrder.splice(before ? tabOrder.indexOf(before) : tabOrder.length, 0, tab);
  return { ...layout, tabOrder };
}

export function restoreIssueLayoutField(
  layout: IssueLayout,
  field: IssueLayoutField,
  saved?: IssueLayout,
): IssueLayout {
  if (layout.fields.some((entry) => entry.field === field)) return layout;
  const reference = saved?.fields.some((entry) => entry.field === field)
    ? saved
    : DEFAULT_ISSUE_LAYOUT;
  const original = reference.fields.find((entry) => entry.field === field);
  if (!original) return layout;

  const neighbors = reference.fields.filter(
    (entry) => entry.region === original.region,
  );
  const present = layout.fields.filter(
    (entry) => entry.region === original.region,
  );
  const index = neighbors.indexOf(original);
  const before = neighbors
    .slice(index + 1)
    .find((entry) => present.some(({ field }) => field === entry.field))?.field;
  const restored = moveIssueLayoutField(layout, field, original.region, before);
  const existingTabs = issueLayoutTabs(layout);
  if (
    !isIssueLayoutTab(original.region) ||
    existingTabs.includes(original.region)
  ) {
    return restored;
  }
  const tab = original.region;
  const referenceTabs = issueLayoutTabs(reference);
  const next = referenceTabs
    .slice(referenceTabs.indexOf(tab) + 1)
    .find((id) => existingTabs.includes(id));
  return moveIssueLayoutTab(restored, tab, next);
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
