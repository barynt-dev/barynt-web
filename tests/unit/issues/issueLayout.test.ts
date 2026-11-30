import { expect, it } from "bun:test";
import {
  addIssueLayoutTab,
  canGroupIssueLayoutField,
  DEFAULT_ISSUE_LAYOUT,
  groupIssueLayoutFields,
  groupIssueLayoutProperties,
  ISSUE_LAYOUT_FIELDS,
  ISSUE_LAYOUT_TAB_NAME_MAX,
  type IssueLayout,
  isIssueLayoutFieldVisible,
  isProtectedIssueLayoutField,
  issueLayoutFieldKind,
  issueLayoutSchema,
  issueLayoutTabGroups,
  issueLayoutTabs,
  moveIssueLayoutField,
  moveIssueLayoutTab,
  moveIssuePropertyGroup,
  moveIssueTabFields,
  nextIssueLayoutTab,
  renameIssueLayoutTab,
  restoreIssueLayoutField,
  sameIssueLayout,
  ungroupIssueProperties,
  updateIssuePropertyGroup,
} from "@/features/issues/issue-layout";

it("moves a field into a tab without duplicating it", () => {
  const layout = moveIssueLayoutField(
    DEFAULT_ISSUE_LAYOUT,
    "status",
    "activity",
  );
  expect(layout.fields.filter(({ field }) => field === "status")).toEqual([
    { field: "status", region: "activity" },
  ]);
  expect(sameIssueLayout(layout, DEFAULT_ISSUE_LAYOUT)).toBe(false);
});

it("detects reordering inside an area and ignores interleaving between areas", () => {
  const reordered = moveIssueLayoutField(
    DEFAULT_ISSUE_LAYOUT,
    "status",
    "sidebar",
    "type",
  );
  expect(sameIssueLayout(reordered, DEFAULT_ISSUE_LAYOUT)).toBe(false);
  const same = moveIssueLayoutField(
    DEFAULT_ISSUE_LAYOUT,
    "attachments",
    "main",
  );
  expect(sameIssueLayout(same, DEFAULT_ISSUE_LAYOUT)).toBe(true);
});

it("derives a new tab from its content and preserves it when the layout is loaded", () => {
  const layout = moveIssueLayoutField(
    DEFAULT_ISSUE_LAYOUT,
    "attachments",
    "tab:attachments",
  );
  const grouped = moveIssueLayoutField(layout, "relations", "tab:attachments");
  expect(issueLayoutTabs(grouped)).toEqual([
    "comments",
    "activity",
    "tab:attachments",
  ]);
  expect(issueLayoutSchema.parse(grouped)).toEqual(grouped);
  expect(sameIssueLayout(grouped, DEFAULT_ISSUE_LAYOUT)).toBe(false);
  expect(
    issueLayoutTabs({
      fields: grouped.fields.filter(
        ({ region }) => region !== "tab:attachments",
      ),
    }),
  ).toEqual(["comments", "activity"]);
});

it("persists tab order separately from the fields in each tab", () => {
  const reordered = moveIssueLayoutTab(
    DEFAULT_ISSUE_LAYOUT,
    "activity",
    "comments",
  );
  expect(issueLayoutTabs(issueLayoutSchema.parse(reordered))).toEqual([
    "activity",
    "comments",
  ]);
  expect(reordered.fields).toEqual(DEFAULT_ISSUE_LAYOUT.fields);
  expect(sameIssueLayout(reordered, DEFAULT_ISSUE_LAYOUT)).toBe(false);
  const moved = moveIssueLayoutField(
    reordered,
    "attachments",
    "tab:attachments",
  );
  expect(issueLayoutTabs(moved)).toEqual([
    "activity",
    "comments",
    "tab:attachments",
  ]);
});

it("moves a tab's fields out together in their existing order", () => {
  const layout = moveIssueLayoutField(
    DEFAULT_ISSUE_LAYOUT,
    "attachments",
    "tab:attachments",
  );
  const grouped = moveIssueLayoutField(
    layout,
    "relations",
    "tab:attachments",
    "attachments",
  );
  const moved = moveIssueTabFields(
    grouped,
    "tab:attachments",
    "sidebar",
    "status",
  );
  expect(
    moved.fields
      .filter(({ region }) => region === "sidebar")
      .slice(0, 4)
      .map(({ field }) => field),
  ).toEqual(["type", "relations", "attachments", "status"]);
  expect(issueLayoutTabs(moved)).toEqual(["comments", "activity"]);
});

it("returns a removed field to its saved position, including its tab", () => {
  const saved = moveIssueLayoutField(
    DEFAULT_ISSUE_LAYOUT,
    "attachments",
    "tab:attachments",
  );
  const reordered = moveIssueLayoutTab(saved, "tab:attachments", "activity");
  const draft = {
    ...reordered,
    fields: reordered.fields.filter(({ field }) => field !== "attachments"),
  };
  expect(
    sameIssueLayout(
      restoreIssueLayoutField(draft, "attachments", reordered),
      reordered,
    ),
  ).toBe(true);
  const missing = {
    fields: DEFAULT_ISSUE_LAYOUT.fields.filter(
      ({ field }) => field !== "status",
    ),
  };
  expect(
    sameIssueLayout(
      restoreIssueLayoutField(missing, "status"),
      DEFAULT_ISSUE_LAYOUT,
    ),
  ).toBe(true);
});

it("restores required fields in existing layouts and keeps their saved placements", () => {
  expect(issueLayoutSchema.parse({ fields: [] }).fields).toEqual([
    { field: "title", region: "main" },
    { field: "comments", region: "comments" },
    { field: "activity", region: "activity" },
  ]);
  expect(
    issueLayoutSchema.parse({
      fields: [
        { field: "description", region: "main" },
        { field: "comments", region: "main" },
      ],
    }).fields,
  ).toEqual([
    { field: "title", region: "main" },
    { field: "description", region: "main" },
    { field: "comments", region: "main" },
    { field: "activity", region: "activity" },
  ]);
  const layout = moveIssueLayoutField(
    DEFAULT_ISSUE_LAYOUT,
    "title",
    "tab:title",
  );
  const moved = moveIssueLayoutField(layout, "activity", "sidebar", "status");
  expect(issueLayoutSchema.parse(moved)).toEqual(moved);
  for (const field of ["title", "comments", "activity"] as const) {
    expect(isProtectedIssueLayoutField(field)).toBe(true);
    expect(isIssueLayoutFieldVisible(field, new Set())).toBe(true);
  }
});

it("rejects duplicate fields", () => {
  expect(
    issueLayoutSchema.safeParse({
      fields: [
        { field: "title", region: "main" },
        { field: "title", region: "sidebar" },
      ],
    }).success,
  ).toBe(false);
});

it("places a new group at the hovered field and derives tabs only from occupied regions", () => {
  const grouped = groupIssueLayoutFields(
    DEFAULT_ISSUE_LAYOUT,
    "attachments",
    "description",
  );
  expect(issueLayoutTabGroups(grouped)).toEqual([
    { id: "tab:description", tabs: ["tab:description", "tab:attachments"] },
    { id: "discussion", tabs: ["comments", "activity"] },
  ]);
  expect(grouped.fields.slice(0, 4)).toEqual([
    { field: "title", region: "main" },
    { field: "description", region: "tab:description" },
    { field: "attachments", region: "tab:attachments" },
    { field: "subIssues", region: "main" },
  ]);
  expect(issueLayoutSchema.parse(grouped)).toEqual(grouped);
  const single = moveIssueTabFields(
    grouped,
    "tab:attachments",
    "main",
    "description",
  );
  expect(issueLayoutTabGroups(single)[0]?.tabs).toEqual(["tab:description"]);
  const regrouped = groupIssueLayoutFields(single, "subIssues", "description");
  expect(issueLayoutTabGroups(regrouped)[0]?.tabs).toEqual([
    "tab:description",
    "tab:subIssues",
  ]);
  const discussion = moveIssueLayoutField(regrouped, "activity", "main");
  expect(issueLayoutTabGroups(discussion).at(-1)?.tabs).toEqual(["comments"]);
  expect(groupIssueLayoutFields(grouped, "status", "description")).toBe(
    grouped,
  );
  expect(sameIssueLayout(grouped, single)).toBe(false);
  const removed = {
    ...grouped,
    fields: grouped.fields.filter(
      ({ field }) => field !== "description" && field !== "attachments",
    ),
  };
  const restored = restoreIssueLayoutField(
    restoreIssueLayoutField(removed, "description", grouped),
    "attachments",
    grouped,
  );
  expect(sameIssueLayout(restored, grouped)).toBe(true);
});

it("splits fields into properties and content, and only groups content", () => {
  const properties = ISSUE_LAYOUT_FIELDS.filter(
    (field) => issueLayoutFieldKind(field) === "property",
  );
  expect(properties).toEqual([
    "type",
    "status",
    "priority",
    "assignee",
    "labels",
    "dueDate",
    "storyPoints",
    "estimateHours",
    "details",
  ]);
  // The default layout keeps every property in the sidebar.
  for (const { field, region } of DEFAULT_ISSUE_LAYOUT.fields) {
    if (issueLayoutFieldKind(field) === "property")
      expect(region).toBe("sidebar");
  }
  expect(properties.some(canGroupIssueLayoutField)).toBe(false);
  expect(canGroupIssueLayoutField("description")).toBe(true);
  expect(
    groupIssueLayoutFields(DEFAULT_ISSUE_LAYOUT, "status", "description"),
  ).toBe(DEFAULT_ISSUE_LAYOUT);
});

it("renames a tab, keeps the name through a save and drops it with the tab", () => {
  const tab = nextIssueLayoutTab(DEFAULT_ISSUE_LAYOUT, "dueDate");
  const withTab = addIssueLayoutTab(DEFAULT_ISSUE_LAYOUT, "dueDate", tab);
  const named = renameIssueLayoutTab(withTab, tab, "  Planning  ");
  expect(named.tabNames).toEqual({ [tab]: "Planning" });
  expect(sameIssueLayout(named, withTab)).toBe(false);
  expect(issueLayoutSchema.parse(named).tabNames).toEqual({
    [tab]: "Planning",
  });

  // The same name again is a no-op, an empty one restores the derived label.
  expect(renameIssueLayoutTab(named, tab, "Planning")).toBe(named);
  const cleared = renameIssueLayoutTab(named, tab, " ");
  expect(cleared.tabNames).toBeUndefined();
  expect(sameIssueLayout(cleared, withTab)).toBe(true);

  // Long names are cut instead of rejected.
  expect(
    renameIssueLayoutTab(withTab, tab, "x".repeat(100)).tabNames?.[tab],
  ).toHaveLength(ISSUE_LAYOUT_TAB_NAME_MAX);

  // A name whose tab is gone is dropped on load, and an emptied named tab
  // isn't reused, so a new tab never inherits an old name in the meantime.
  const emptied = moveIssueLayoutField(named, "dueDate", "sidebar");
  expect(issueLayoutSchema.parse(emptied).tabNames).toBeUndefined();
  expect(nextIssueLayoutTab(emptied, "dueDate")).not.toBe(tab);
});

it("ignores blank or orphaned tab names instead of rejecting the layout", () => {
  const parsed = issueLayoutSchema.safeParse({
    fields: DEFAULT_ISSUE_LAYOUT.fields,
    tabNames: { comments: "   ", activity: "History", "tab:labels": "Gone" },
  });
  expect(parsed.success).toBe(true);
  expect(parsed.data?.tabNames).toEqual({ activity: "History" });
});

const regionOf = (layout: IssueLayout, region: string) =>
  layout.fields
    .filter((entry) => entry.region === region)
    .map(({ field, group }) => (group ? `${field}@${group}` : field));

it("groups properties at the target, side by side in the main area and as rows in the sidebar", () => {
  const sidebar = groupIssueLayoutProperties(
    DEFAULT_ISSUE_LAYOUT,
    "priority",
    "type",
  );
  expect(sidebar.propertyGroups).toEqual({ g1: { orientation: "vertical" } });
  expect(regionOf(sidebar, "sidebar").slice(0, 4)).toEqual([
    "type@g1",
    "priority@g1",
    "status",
    "assignee",
  ]);

  const inMain = groupIssueLayoutProperties(
    moveIssueLayoutField(DEFAULT_ISSUE_LAYOUT, "status", "main", "description"),
    "assignee",
    "status",
  );
  expect(inMain.propertyGroups?.g1.orientation).toBe("horizontal");
  expect(regionOf(inMain, "main").slice(0, 3)).toEqual([
    "title",
    "status@g1",
    "assignee@g1",
  ]);

  // A third property joins the existing group after the hovered member.
  const three = groupIssueLayoutProperties(sidebar, "labels", "type");
  expect(Object.keys(three.propertyGroups ?? {})).toEqual(["g1"]);
  expect(regionOf(three, "sidebar").slice(0, 3)).toEqual([
    "type@g1",
    "labels@g1",
    "priority@g1",
  ]);

  // Content never joins a property group.
  expect(
    groupIssueLayoutProperties(DEFAULT_ISSUE_LAYOUT, "description", "type"),
  ).toBe(DEFAULT_ISSUE_LAYOUT);
});

it("keeps a group together and drops it once its last member leaves", () => {
  const grouped = groupIssueLayoutProperties(
    DEFAULT_ISSUE_LAYOUT,
    "priority",
    "type",
  );
  // A keyboard step next to another member stays in the group.
  const stepped = moveIssueLayoutField(grouped, "priority", "sidebar", "type");
  expect(regionOf(stepped, "sidebar").slice(0, 2)).toEqual([
    "priority@g1",
    "type@g1",
  ]);
  // Leaving the group explicitly, then the last member, removes it.
  const one = moveIssueLayoutField(
    grouped,
    "priority",
    "main",
    undefined,
    null,
  );
  expect(one.propertyGroups?.g1).toBeDefined();
  expect(one.fields.find(({ field }) => field === "priority")?.group).toBe(
    undefined,
  );
  const none = moveIssueLayoutField(one, "type", "main", undefined, null);
  expect(none.propertyGroups).toBeUndefined();
});

it("moves, configures and dissolves a whole group", () => {
  const grouped = groupIssueLayoutProperties(
    DEFAULT_ISSUE_LAYOUT,
    "priority",
    "type",
  );
  const moved = moveIssuePropertyGroup(grouped, "g1", "main", "description");
  expect(regionOf(moved, "main").slice(0, 4)).toEqual([
    "title",
    "type@g1",
    "priority@g1",
    "description",
  ]);

  const titled = updateIssuePropertyGroup(moved, "g1", {
    orientation: "horizontal",
    title: "  Overview ",
  });
  expect(titled.propertyGroups?.g1).toEqual({
    orientation: "horizontal",
    title: "Overview",
  });
  expect(sameIssueLayout(titled, moved)).toBe(false);
  expect(
    updateIssuePropertyGroup(titled, "g1", { title: "" }).propertyGroups?.g1,
  ).toEqual({ orientation: "horizontal" });

  const dissolved = ungroupIssueProperties(titled, "g1");
  expect(dissolved.propertyGroups).toBeUndefined();
  expect(regionOf(dissolved, "main").slice(0, 3)).toEqual([
    "title",
    "type",
    "priority",
  ]);
});

it("repairs stored groups instead of rejecting the layout", () => {
  const parsed = issueLayoutSchema.parse({
    fields: [
      { field: "status", region: "sidebar", group: "g1" },
      { field: "type", region: "sidebar" },
      // Split from its group and in another region: joins the first member.
      { field: "priority", region: "main", group: "g1" },
      // Content and unknown groups lose their membership.
      { field: "description", region: "main", group: "g1" },
      { field: "assignee", region: "sidebar", group: "g9" },
    ],
    propertyGroups: {
      g1: { orientation: "vertical", title: "  Triage  " },
      g2: { orientation: "horizontal" },
    },
  });
  expect(parsed.propertyGroups).toEqual({
    g1: { orientation: "vertical", title: "Triage" },
  });
  expect(regionOf(parsed, "sidebar")).toEqual([
    "status@g1",
    "priority@g1",
    "type",
    "assignee",
  ]);
  expect(regionOf(parsed, "main")).toEqual(["title", "description"]);
});
