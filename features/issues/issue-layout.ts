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
  const tabs = new Set<IssueLayoutTab>();
  for (const { region } of layout.fields) {
    if (isIssueLayoutTab(region)) tabs.add(region);
  }
  const order = layout.tabOrder?.filter((tab) => tabs.has(tab)) ?? [];
  return [...new Set([...order, ...tabs])];
}

export function issueLayoutTabGroups(
  layout: IssueLayout,
  tabs = issueLayoutTabs(layout),
): { id: IssueLayoutTab | "discussion"; tabs: IssueLayoutTab[] }[] {
  const inline = (Object.keys(layout.tabGroups ?? {}) as IssueLayoutTab[]).map(
    (id) => ({
      id,
      tabs: tabs.filter((tab) => layout.tabGroups?.[id]?.includes(tab)),
    }),
  );
  return [
    ...inline.filter((group) => group.tabs.length > 0),
    {
      id: "discussion",
      tabs: tabs.filter(
        (tab) => !inline.some((group) => group.tabs.includes(tab)),
      ),
    },
  ];
}

export function canGroupIssueLayoutField(field: IssueLayoutField) {
  return (
    isProtectedIssueLayoutField(field) ||
    field === "description" ||
    field === "attachments" ||
    field === "subIssues" ||
    field === "relations"
  );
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
  const taken = new Set([
    ...issueLayoutTabs(layout),
    ...Object.keys(layout.tabGroups ?? {}),
  ]);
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
    tabGroups: z
      .partialRecord(
        z.custom<IssueLayoutTab>(isTabId),
        z
          .array(z.custom<IssueLayoutTab>(isTabId))
          .max(ISSUE_LAYOUT_FIELDS.length),
      )
      .refine((groups) => {
        const members = Object.values(groups).flat();
        return (
          Object.keys(groups).length <= ISSUE_LAYOUT_FIELDS.length &&
          new Set(members).size === members.length
        );
      })
      .optional(),
  })
  .refine(
    ({ fields }) =>
      new Set(fields.map(({ field }) => field)).size === fields.length,
  )
  .transform(({ fields, tabOrder, tabGroups }) => ({
    ...(tabOrder && { tabOrder: [...new Set(tabOrder)] }),
    ...(tabGroups && { tabGroups }),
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
  if (
    !before &&
    isIssueLayoutTab(region) &&
    layout.fields.findLast((entry) => entry.region === region)?.field === field
  )
    return layout;
  const fields = layout.fields.filter((entry) => entry.field !== field);
  const insert = fields.findIndex((entry) => entry.field === before);
  const group = Object.values(layout.tabGroups ?? {}).find(
    (tabs) => isIssueLayoutTab(region) && tabs?.includes(region),
  );
  const groupEnd =
    group &&
    fields.findLastIndex(
      (entry) => isIssueLayoutTab(entry.region) && group.includes(entry.region),
    );
  const index =
    insert >= 0
      ? insert
      : groupEnd != null && groupEnd >= 0
        ? groupEnd + 1
        : fields.length;
  fields.splice(index, 0, { field, region });
  return { ...layout, fields, tabOrder: issueLayoutTabs(layout) };
}

export function addIssueLayoutTab(
  layout: IssueLayout,
  field: IssueLayoutField,
  tab: IssueLayoutTab,
  before?: IssueLayoutTab,
  groupId?: IssueLayoutTab,
) {
  const tabGroups = compactIssueTabGroups(layout);
  if (groupId) tabGroups[groupId] = [...(tabGroups[groupId] ?? []), tab];
  const withGroup =
    groupId || layout.tabGroups ? { ...layout, tabGroups } : layout;
  return moveIssueLayoutTab(
    moveIssueLayoutField(withGroup, field, tab),
    tab,
    before,
  );
}

function compactIssueTabGroups(layout: IssueLayout) {
  return Object.fromEntries(
    issueLayoutTabGroups(layout)
      .filter(({ id }) => id !== "discussion")
      .map(({ id, tabs }) => [id, tabs]),
  ) as NonNullable<IssueLayout["tabGroups"]>;
}

export function groupIssueLayoutFields(
  layout: IssueLayout,
  field: IssueLayoutField,
  target: IssueLayoutField,
) {
  const destination = layout.fields.find((entry) => entry.field === target);
  if (
    field === target ||
    !destination ||
    !canGroupIssueLayoutField(field) ||
    !canGroupIssueLayoutField(target) ||
    destination.region === "sidebar"
  )
    return layout;

  const tab = nextIssueLayoutTab(layout, field);
  if (isIssueLayoutTab(destination.region)) {
    const targetTab = destination.region;
    const group = issueLayoutTabGroups(layout).find(({ tabs }) =>
      tabs.includes(targetTab),
    );
    return addIssueLayoutTab(
      layout,
      field,
      tab,
      undefined,
      group?.id === "discussion" ? undefined : group?.id,
    );
  }
  const targetTab = nextIssueLayoutTab(layout, target);
  const grouped = {
    ...layout,
    fields: layout.fields.map((entry) =>
      entry.field === target ? { field: target, region: targetTab } : entry,
    ),
    tabGroups: { ...compactIssueTabGroups(layout), [targetTab]: [targetTab] },
  };
  return addIssueLayoutTab(grouped, field, tab, undefined, targetTab);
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
  const insert = fields.findIndex((field) => field.field === before);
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
  let before = neighbors
    .slice(index + 1)
    .find((entry) => present.some(({ field }) => field === entry.field))?.field;
  const region = original.region;
  const existingTabs = issueLayoutTabs(layout);
  if (!isIssueLayoutTab(region) || existingTabs.includes(region)) {
    return moveIssueLayoutField(layout, field, region, before);
  }
  const referenceGroups = issueLayoutTabGroups(reference);
  const group = referenceGroups.find(({ tabs }) => tabs.includes(region));
  let destination = layout;
  if (group && group.id !== "discussion") {
    const tabGroups = compactIssueTabGroups(layout);
    if (!tabGroups[group.id]) {
      const anchor = reference.fields.findIndex(
        ({ region }) => isIssueLayoutTab(region) && group.tabs.includes(region),
      );
      const inlineTabs = Object.values(tabGroups).flat();
      const mainFields = new Set(
        layout.fields
          .filter(
            ({ region }) =>
              region === "main" ||
              (isIssueLayoutTab(region) && inlineTabs.includes(region)),
          )
          .map(({ field }) => field),
      );
      before ??= reference.fields
        .slice(anchor + 1)
        .find(({ field }) => mainFields.has(field))?.field;
    }
    tabGroups[group.id] = [...(tabGroups[group.id] ?? []), region];
    destination = { ...layout, tabGroups };
  }
  const restored = moveIssueLayoutField(destination, field, region, before);
  const referenceTabs = group?.tabs ?? issueLayoutTabs(reference);
  const next = referenceTabs
    .slice(referenceTabs.indexOf(region) + 1)
    .find((id) => existingTabs.includes(id));
  return moveIssueLayoutTab(restored, region, next);
}

export function sameIssueLayout(a: IssueLayout, b: IssueLayout): boolean {
  const aTabs = issueLayoutTabs(a);
  const groups = (layout: IssueLayout) =>
    issueLayoutTabGroups(layout)
      .filter(({ tabs }) => tabs.length)
      .map(({ id, tabs }) => [id, ...tabs].join(","))
      .sort()
      .join("|");
  if (groups(a) !== groups(b)) return false;
  const mainOrder = (layout: IssueLayout) => {
    const inline = issueLayoutTabGroups(layout).filter(
      ({ id }) => id !== "discussion",
    );
    return [
      ...new Set(
        layout.fields.flatMap(({ field, region }) => {
          if (region === "main") return [field];
          const group = inline.find(
            ({ tabs }) => isIssueLayoutTab(region) && tabs.includes(region),
          );
          return group ? [group.id] : [];
        }),
      ),
    ].join(",");
  };
  if (mainOrder(a) !== mainOrder(b)) return false;
  return (["main", "sidebar", ...aTabs] as const).every((region) => {
    const fields = (layout: IssueLayout) =>
      layout.fields
        .filter((entry) => entry.region === region)
        .map(({ field }) => field);
    return fields(a).join(",") === fields(b).join(",");
  });
}
