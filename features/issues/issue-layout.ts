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

/**
 * Properties are compact key/value rows (status, assignee, dates, …) that sit
 * in the sidebar by default. Content fields are full sections with their own
 * heading (description, sub-issues, comments, …). Only content fields can be
 * hovered onto each other to form a tab group; both kinds can be moved into
 * an existing tab or start a new one from the tab bar.
 */
export const ISSUE_LAYOUT_PROPERTY_FIELDS = [
  "type",
  "status",
  "priority",
  "assignee",
  "dueDate",
  "storyPoints",
  "estimateHours",
  "labels",
  "details",
] as const satisfies readonly IssueLayoutField[];
export type IssueLayoutFieldKind = "property" | "content";

export function issueLayoutFieldKind(
  field: IssueLayoutField,
): IssueLayoutFieldKind {
  return (ISSUE_LAYOUT_PROPERTY_FIELDS as readonly string[]).includes(field)
    ? "property"
    : "content";
}

/**
 * Properties can be bundled into a group: a card with an optional title that
 * lays its properties out side by side (`horizontal`) or as rows
 * (`vertical`). A field joins a group through `fields[].group`; the members
 * of a group always sit next to each other in one region, at the place of
 * the first one (`normalizeIssuePropertyGroups`).
 */
export const ISSUE_PROPERTY_GROUP_ORIENTATIONS = [
  "horizontal",
  "vertical",
] as const;
export type IssuePropertyGroupOrientation =
  (typeof ISSUE_PROPERTY_GROUP_ORIENTATIONS)[number];
export type IssuePropertyGroup = {
  orientation: IssuePropertyGroupOrientation;
  title?: string;
};
const PROPERTY_GROUP_ID = /^g[1-9]\d{0,2}$/;

/** Longest custom tab name; longer input is cut, not rejected. */
export const ISSUE_LAYOUT_TAB_NAME_MAX = 40;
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
  return issueLayoutFieldKind(field) === "content";
}

/** The custom name of a tab, or `undefined` while it uses its derived one. */
export function issueLayoutTabName(layout: IssueLayout, tab: IssueLayoutTab) {
  return layout.tabNames?.[tab];
}

/** Names a tab; an empty name returns it to its derived label. */
export function renameIssueLayoutTab(
  layout: IssueLayout,
  tab: IssueLayoutTab,
  name: string,
): IssueLayout {
  const trimmed = name.trim().slice(0, ISSUE_LAYOUT_TAB_NAME_MAX);
  const { [tab]: _, ...rest } = layout.tabNames ?? {};
  if (!trimmed && !layout.tabNames?.[tab]) return layout;
  if (trimmed && trimmed === layout.tabNames?.[tab]) return layout;
  const tabNames = trimmed ? { ...rest, [tab]: trimmed } : rest;
  const { tabNames: _old, ...base } = layout;
  return Object.keys(tabNames).length ? { ...base, tabNames } : base;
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
    ...Object.keys(layout.tabNames ?? {}),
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

type IssueLayoutTabNames = Partial<Record<IssueLayoutTab, string>>;

/** Drops empty names and names of tabs that no longer hold a field. */
function liveTabNames(
  fields: readonly { region: IssueLayoutRegion }[],
  tabNames: IssueLayoutTabNames,
): { tabNames?: IssueLayoutTabNames } {
  const live = Object.entries(tabNames).flatMap(([tab, name]) => {
    const trimmed = name?.trim().slice(0, ISSUE_LAYOUT_TAB_NAME_MAX);
    return trimmed && fields.some(({ region }) => region === tab)
      ? [[tab, trimmed] as const]
      : [];
  });
  return live.length ? { tabNames: Object.fromEntries(live) } : {};
}

export const issueLayoutSchema = z
  .object({
    fields: z
      .array(
        z.object({
          field: z.enum(ISSUE_LAYOUT_FIELDS),
          region: z.custom<IssueLayoutRegion>(isIssueLayoutRegion),
          group: z.string().regex(PROPERTY_GROUP_ID).optional(),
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
    propertyGroups: z
      .record(
        z.string().regex(PROPERTY_GROUP_ID),
        z.object({
          orientation: z.enum(ISSUE_PROPERTY_GROUP_ORIENTATIONS),
          // Lenient like tab names: trimmed and cut, never rejected.
          title: z
            .string()
            .max(ISSUE_LAYOUT_TAB_NAME_MAX * 4)
            .optional(),
        }),
      )
      .optional(),
    tabNames: z
      .partialRecord(
        z.custom<IssueLayoutTab>(isTabId),
        // Lenient on purpose: an odd name is trimmed or dropped by
        // `liveTabNames`, it never throws the whole layout away.
        z.string().max(ISSUE_LAYOUT_TAB_NAME_MAX * 4),
      )
      .optional(),
  })
  .refine(
    ({ fields }) =>
      new Set(fields.map(({ field }) => field)).size === fields.length,
  )
  .transform(
    ({
      fields,
      tabOrder,
      tabGroups,
      tabNames,
      propertyGroups,
    }): IssueLayout => {
      const all = [
        ...(!fields.some(({ field }) => field === "title")
          ? [DEFAULT_TITLE_FIELD]
          : []),
        ...fields,
        ...DEFAULT_DISCUSSION_FIELDS.filter(
          (entry) => !fields.some(({ field }) => field === entry.field),
        ),
      ];
      return normalizeIssuePropertyGroups({
        ...(tabOrder && { tabOrder: [...new Set(tabOrder)] }),
        ...(tabGroups && { tabGroups }),
        ...(tabNames && liveTabNames(all, tabNames)),
        ...(propertyGroups && {
          propertyGroups: Object.fromEntries(
            Object.entries(propertyGroups).map(([id, group]) => {
              const title = group.title
                ?.trim()
                .slice(0, ISSUE_LAYOUT_TAB_NAME_MAX);
              return [
                id,
                { orientation: group.orientation, ...(title && { title }) },
              ];
            }),
          ),
        }),
        fields: all,
      });
    },
  );

export type IssueLayoutFieldEntry = {
  field: IssueLayoutField;
  region: IssueLayoutRegion;
  /** The property group it belongs to, see `IssuePropertyGroup`. */
  group?: string;
};

/** Written out rather than inferred: the schema's transform uses it. A
 *  type, not an interface, so it stays assignable to Prisma's `Json`. */
export type IssueLayout = {
  fields: IssueLayoutFieldEntry[];
  tabOrder?: IssueLayoutTab[];
  tabGroups?: Partial<Record<IssueLayoutTab, IssueLayoutTab[]>>;
  tabNames?: Partial<Record<IssueLayoutTab, string>>;
  propertyGroups?: Record<string, IssuePropertyGroup>;
};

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

/**
 * Moves a field to `region`, in front of `before` (or to the end).
 *
 * `group` decides the property group it lands in: a group id joins that
 * group, `null` leaves every group. Left out, a field keeps its group only
 * when it moves next to another member of it (keyboard steps inside a
 * group), and leaves it otherwise.
 */
export function moveIssueLayoutField(
  layout: IssueLayout,
  field: IssueLayoutField,
  region: IssueLayoutRegion,
  before?: IssueLayoutField,
  group?: string | null,
): IssueLayout {
  if (field === before) return layout;
  const current = layout.fields.find((entry) => entry.field === field);
  const neighbor = layout.fields.find((entry) => entry.field === before);
  const nextGroup =
    issueLayoutFieldKind(field) !== "property"
      ? undefined
      : group === undefined
        ? current?.group && neighbor?.group === current.group
          ? current.group
          : undefined
        : (group ?? undefined);
  if (
    !before &&
    nextGroup === current?.group &&
    isIssueLayoutTab(region) &&
    layout.fields.findLast((entry) => entry.region === region)?.field === field
  )
    return layout;
  const fields = layout.fields.filter((entry) => entry.field !== field);
  const insert = fields.findIndex((entry) => entry.field === before);
  const tabGroup = Object.values(layout.tabGroups ?? {}).find(
    (tabs) => isIssueLayoutTab(region) && tabs?.includes(region),
  );
  const groupEnd =
    tabGroup &&
    fields.findLastIndex(
      (entry) =>
        isIssueLayoutTab(entry.region) && tabGroup.includes(entry.region),
    );
  const index =
    insert >= 0
      ? insert
      : groupEnd != null && groupEnd >= 0
        ? groupEnd + 1
        : fields.length;
  fields.splice(index, 0, {
    field,
    region,
    ...(nextGroup && { group: nextGroup }),
  });
  return normalizeIssuePropertyGroups({
    ...layout,
    fields,
    tabOrder: issueLayoutTabs(layout),
  });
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
  const names = (layout: IssueLayout) =>
    issueLayoutTabs(layout)
      .map((tab) => `${tab}=${layout.tabNames?.[tab] ?? ""}`)
      .sort()
      .join("|");
  if (names(a) !== names(b)) return false;
  // Groups compare by their members and settings, not by their ids.
  const propertyGroups = (layout: IssueLayout) =>
    layout.fields
      .filter((entry) => entry.group)
      .map(({ field, group = "" }) => {
        const first = layout.fields.find((entry) => entry.group === group);
        const config = layout.propertyGroups?.[group];
        return `${field}@${first?.field}:${config?.orientation}:${config?.title ?? ""}`;
      })
      .join("|");
  if (propertyGroups(a) !== propertyGroups(b)) return false;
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

/**
 * Restores the property group invariants after any change: only properties
 * belong to a group, a member names a group that exists, the members of a
 * group share the region of the first one and follow it directly, and a
 * group without members is gone.
 */
export function normalizeIssuePropertyGroups(layout: IssueLayout): IssueLayout {
  const groups = layout.propertyGroups ?? {};
  const members = new Map<string, IssueLayout["fields"]>();
  for (const entry of layout.fields) {
    if (
      !entry.group ||
      !groups[entry.group] ||
      issueLayoutFieldKind(entry.field) !== "property"
    )
      continue;
    const list = members.get(entry.group) ?? [];
    list.push(entry);
    members.set(entry.group, list);
  }
  const fields: IssueLayout["fields"] = [];
  for (const entry of layout.fields) {
    const group = entry.group ? members.get(entry.group) : undefined;
    // Only a valid member counts; anyone else just loses the reference.
    if (!group?.includes(entry)) {
      if (entry.group) {
        const { group: _, ...rest } = entry;
        fields.push(rest);
      } else fields.push(entry);
      continue;
    }
    if (group[0] !== entry) continue;
    const region = entry.region;
    for (const member of group) fields.push({ ...member, region });
  }
  const live = Object.fromEntries(
    Object.entries(groups).filter(([id]) => members.has(id)),
  );
  const changed =
    fields.length !== layout.fields.length ||
    fields.some((entry, index) => {
      const old = layout.fields[index];
      return (
        entry.field !== old.field ||
        entry.region !== old.region ||
        entry.group !== old.group
      );
    }) ||
    Object.keys(live).length !== Object.keys(groups).length;
  if (!changed) return layout;
  const { propertyGroups: _, ...base } = layout;
  return Object.keys(live).length
    ? { ...base, fields, propertyGroups: live }
    : { ...base, fields };
}

export function issuePropertyGroupMembers(layout: IssueLayout, id: string) {
  return layout.fields.filter((entry) => entry.group === id);
}

function nextIssuePropertyGroupId(layout: IssueLayout) {
  const taken = new Set(Object.keys(layout.propertyGroups ?? {}));
  let index = 1;
  while (taken.has(`g${index}`)) index += 1;
  return `g${index}`;
}

/**
 * Bundles `field` with `target`: into the target's group when it has one,
 * otherwise into a new group at the target's place. A new group lays its
 * properties out side by side, except in the narrow sidebar.
 */
export function groupIssueLayoutProperties(
  layout: IssueLayout,
  field: IssueLayoutField,
  target: IssueLayoutField,
): IssueLayout {
  const destination = layout.fields.find((entry) => entry.field === target);
  if (
    field === target ||
    !destination ||
    issueLayoutFieldKind(field) !== "property" ||
    issueLayoutFieldKind(target) !== "property"
  )
    return layout;
  const id = destination.group ?? nextIssuePropertyGroupId(layout);
  const propertyGroups = {
    ...layout.propertyGroups,
    [id]: layout.propertyGroups?.[id] ?? {
      orientation:
        destination.region === "sidebar"
          ? ("vertical" as const)
          : ("horizontal" as const),
    },
  };
  const withTarget = {
    ...layout,
    propertyGroups,
    fields: layout.fields.map((entry) =>
      entry.field === target ? { ...entry, group: id } : entry,
    ),
  };
  const after = withTarget.fields.slice(
    withTarget.fields.findIndex((entry) => entry.field === target) + 1,
  );
  const next = after.find((entry) => entry.field !== field)?.field;
  return moveIssueLayoutField(withTarget, field, destination.region, next, id);
}

/** Moves a whole group, its members in their order, in front of `before`. */
export function moveIssuePropertyGroup(
  layout: IssueLayout,
  id: string,
  region: IssueLayoutRegion,
  before?: IssueLayoutField,
): IssueLayout {
  const moved = issuePropertyGroupMembers(layout, id);
  if (!moved.length || moved.some((entry) => entry.field === before))
    return layout;
  const fields = layout.fields.filter((entry) => entry.group !== id);
  const insert = fields.findIndex((entry) => entry.field === before);
  fields.splice(
    insert < 0 ? fields.length : insert,
    0,
    ...moved.map((entry) => ({ ...entry, region })),
  );
  return normalizeIssuePropertyGroups({
    ...layout,
    fields,
    tabOrder: issueLayoutTabs(layout),
  });
}

/** Changes a group's layout or title; an empty title removes it. */
export function updateIssuePropertyGroup(
  layout: IssueLayout,
  id: string,
  patch: { orientation?: IssuePropertyGroupOrientation; title?: string },
): IssueLayout {
  const group = layout.propertyGroups?.[id];
  if (!group) return layout;
  const title =
    patch.title === undefined
      ? group.title
      : patch.title.trim().slice(0, ISSUE_LAYOUT_TAB_NAME_MAX) || undefined;
  const orientation = patch.orientation ?? group.orientation;
  if (title === group.title && orientation === group.orientation) return layout;
  return {
    ...layout,
    propertyGroups: {
      ...layout.propertyGroups,
      [id]: { orientation, ...(title && { title }) },
    },
  };
}

/** Dissolves a group; its properties stay where they are. */
export function ungroupIssueProperties(
  layout: IssueLayout,
  id: string,
): IssueLayout {
  if (!layout.propertyGroups?.[id]) return layout;
  const { [id]: _, ...rest } = layout.propertyGroups;
  return normalizeIssuePropertyGroups({ ...layout, propertyGroups: rest });
}
