import { describe, expect, it } from "bun:test";
import {
  addIssueDivider,
  addIssueLayoutTab,
  addIssuePropertyToGroup,
  addIssueWidget,
  canGroupIssueLayoutField,
  copyIssueLayoutFields,
  createIssuePropertyGroup,
  createIssueTabs,
  DEFAULT_COMPACT_ISSUE_LAYOUT,
  DEFAULT_ISSUE_FIELDS,
  DEFAULT_ISSUE_LAYOUT,
  dissolveIssueTabGroup,
  groupIssueLayoutFields,
  groupIssueLayoutProperties,
  ISSUE_DIVIDER_MAX,
  ISSUE_LAYOUT_FIELDS,
  ISSUE_LAYOUT_TAB_NAME_MAX,
  type IssueLayout,
  type IssueLayoutField,
  type IssueLayoutFieldEntry,
  type IssueLayoutTab,
  isIssueLayoutFieldVisible,
  isIssueLayoutTab,
  isProtectedIssueLayoutField,
  issueBaseField,
  issueLayoutFieldKind,
  issueLayoutFieldMessage,
  issueLayoutSchema,
  issueLayoutTabGroups,
  issueLayoutTabs,
  issuePinnedFields,
  issueShownAccent,
  issueTabGroupColumn,
  issueTabGroupShowsIcons,
  issueWidgetColorParts,
  issueWidgetSize,
  issueWidgetSizes,
  moveIssueLayoutField,
  moveIssueLayoutTab,
  moveIssuePropertyGroup,
  moveIssueTabFields,
  moveIssueTabGroup,
  moveIssueTabToGroup,
  nextIssueCustomField,
  nextIssueLayoutTab,
  removeIssueLayoutField,
  removeIssuePropertyFromGroup,
  renameIssueLayoutTab,
  restoreIssueLayoutField,
  sameIssueLayout,
  setIssueLayoutTabIcon,
  stepIssueLayoutField,
  stepIssuePropertyInGroup,
  ungroupIssueProperties,
  updateIssuePropertyGroup,
  updateIssueTabGroup,
  updateIssueWidget,
  withDiscussionGroup,
} from "@/features/issues/widgets/model/issue-layout";
import {
  cleanIssueWidgetConfig,
  hasIssueValueColor,
  hasIssueValueIcon,
  hasIssueWidgetView,
  hasOwnIssueCard,
  type IssueWidgetConfig,
  isIssueAddedField,
  isIssueCardWidget,
  issueAddedKind,
  issueCommentView,
  issueListSources,
  issueListStyle,
  issueWidgetConfigSchema,
} from "@/features/issues/widgets/model/issue-widgets";
import { BASIC_ISSUE_LAYOUT } from "./fixtures/basicIssueLayout";

it("moves a field into a tab without duplicating it", () => {
  const layout = moveIssueLayoutField(BASIC_ISSUE_LAYOUT, "status", "activity");
  expect(layout.fields.filter(({ field }) => field === "status")).toEqual([
    { field: "status", region: "activity" },
  ]);
  expect(sameIssueLayout(layout, BASIC_ISSUE_LAYOUT)).toBe(false);
});

it("detects reordering inside an area and ignores interleaving between areas", () => {
  const reordered = moveIssueLayoutField(
    BASIC_ISSUE_LAYOUT,
    "status",
    "sidebar",
    "type",
  );
  expect(sameIssueLayout(reordered, BASIC_ISSUE_LAYOUT)).toBe(false);
  const same = moveIssueLayoutField(BASIC_ISSUE_LAYOUT, "attachments", "main");
  expect(sameIssueLayout(same, BASIC_ISSUE_LAYOUT)).toBe(true);
});

it("derives a new tab from its content and preserves it when the layout is loaded", () => {
  const layout = moveIssueLayoutField(
    BASIC_ISSUE_LAYOUT,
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
  expect(sameIssueLayout(grouped, BASIC_ISSUE_LAYOUT)).toBe(false);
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
    BASIC_ISSUE_LAYOUT,
    "activity",
    "comments",
  );
  expect(issueLayoutTabs(issueLayoutSchema.parse(reordered))).toEqual([
    "activity",
    "comments",
  ]);
  expect(reordered.fields).toEqual(BASIC_ISSUE_LAYOUT.fields);
  expect(sameIssueLayout(reordered, BASIC_ISSUE_LAYOUT)).toBe(false);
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
    BASIC_ISSUE_LAYOUT,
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
    BASIC_ISSUE_LAYOUT,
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
    fields: BASIC_ISSUE_LAYOUT.fields.filter(({ field }) => field !== "status"),
  };
  expect(
    sameIssueLayout(
      restoreIssueLayoutField(missing, "status", BASIC_ISSUE_LAYOUT),
      BASIC_ISSUE_LAYOUT,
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
  const layout = moveIssueLayoutField(BASIC_ISSUE_LAYOUT, "title", "tab:title");
  const moved = moveIssueLayoutField(layout, "activity", "sidebar", "status");
  expect(issueLayoutSchema.parse(moved)).toEqual(moved);
  for (const field of ["title", "comments", "activity"] as const) {
    expect(isProtectedIssueLayoutField(field)).toBe(field === "title");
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
    BASIC_ISSUE_LAYOUT,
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
    expect.objectContaining({ field: "parent", region: "main" }),
  ]);
  expect(issueLayoutSchema.parse(grouped)).toEqual(grouped);
  const single = moveIssueTabFields(
    grouped,
    "tab:attachments",
    "main",
    "description",
  );
  // One tab is no tab bar: the description is an ordinary widget again.
  expect(issueLayoutTabGroups(single).map(({ id }) => id)).toEqual([
    "discussion",
  ]);
  expect(widgetOf(single, "description")?.region).toBe("main");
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
    "project",
    "creator",
    "created",
    "updated",
    "updatedBy",
  ]);
  // The default layout keeps every property in the sidebar.
  for (const { field, region } of BASIC_ISSUE_LAYOUT.fields) {
    if (issueLayoutFieldKind(field) === "property")
      expect(region).toBe("sidebar");
  }
  expect(properties.some(canGroupIssueLayoutField)).toBe(false);
  expect(canGroupIssueLayoutField("description")).toBe(true);
  expect(
    groupIssueLayoutFields(BASIC_ISSUE_LAYOUT, "status", "description"),
  ).toBe(BASIC_ISSUE_LAYOUT);
});

it("renames a tab, keeps the name through a save and drops it with the tab", () => {
  const tab = nextIssueLayoutTab(BASIC_ISSUE_LAYOUT, "dueDate");
  const withTab = addIssueLayoutTab(BASIC_ISSUE_LAYOUT, "dueDate", tab);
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
    fields: BASIC_ISSUE_LAYOUT.fields,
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
    BASIC_ISSUE_LAYOUT,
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
    moveIssueLayoutField(BASIC_ISSUE_LAYOUT, "status", "main", "description"),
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
    groupIssueLayoutProperties(BASIC_ISSUE_LAYOUT, "description", "type"),
  ).toBe(BASIC_ISSUE_LAYOUT);
});

it("keeps a group together and drops it once its last member leaves", () => {
  const grouped = groupIssueLayoutProperties(
    BASIC_ISSUE_LAYOUT,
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
    BASIC_ISSUE_LAYOUT,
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

it("repairs stored groups and retains widget members", () => {
  const parsed = issueLayoutSchema.parse({
    fields: [
      { field: "status", region: "sidebar", group: "g1" },
      { field: "type", region: "sidebar" },
      // Split from its group and in another region: joins the first member.
      { field: "priority", region: "main", group: "g1" },
      // Content joins the group too. Title, dividers and unknown groups do not.
      { field: "description", region: "main", group: "g1" },
      { field: "title", region: "main", group: "g1" },
      { field: "divider-1", region: "main", group: "g1" },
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
    "description@g1",
    "type",
    "assignee",
  ]);
  expect(regionOf(parsed, "main")).toEqual(["title", "divider-1"]);
});

const widgetOf = (layout: IssueLayout, field: string) =>
  layout.fields.find((entry) => entry.field === field);

it("offers every widget half or the whole width, a divider only the row", () => {
  for (const field of ["title", "status", "labels", "description", "note-1"])
    expect(issueWidgetSizes(field as IssueLayoutField)).toEqual(["M", "W"]);
  expect(issueWidgetSizes("divider-1")).toEqual(["W"]);
  expect(issueWidgetSize({ field: "status" })).toBe("M");
  expect(issueWidgetSize({ field: "labels" })).toBe("W");
  expect(issueWidgetSize({ field: "description" })).toBe("W");
  const stepped = stepIssueLayoutField(
    BASIC_ISSUE_LAYOUT,
    "labels",
    -1,
    (field) =>
      !["dueDate", "storyPoints", "estimateHours"].includes(field as string),
  );
  const fields = stepped.fields.map(({ field }) => field);
  expect(fields.indexOf("labels")).toBe(fields.indexOf("assignee") - 1);
});

it("reads the sizes layouts were once saved with as the nearest of the two", () => {
  const parsed = issueLayoutSchema.parse({
    ...JSON.parse(JSON.stringify(BASIC_ISSUE_LAYOUT)),
    fields: [
      { field: "status", region: "sidebar", size: "XS" },
      { field: "priority", region: "sidebar", size: "S" },
      { field: "description", region: "main", size: "L" },
      { field: "assignee", region: "sidebar", size: "huge" },
    ],
  });
  expect(widgetOf(parsed, "status")?.size).toBeUndefined(); // M, the default
  expect(widgetOf(parsed, "priority")?.size).toBeUndefined();
  expect(widgetOf(parsed, "description")?.size).toBeUndefined(); // W, the default
  expect(widgetOf(parsed, "assignee")?.size).toBeUndefined();
  const wide = issueLayoutSchema.parse({
    ...JSON.parse(JSON.stringify(BASIC_ISSUE_LAYOUT)),
    fields: [{ field: "status", region: "sidebar", size: "L" }],
  });
  expect(widgetOf(wide, "status")?.size).toBe("W");
});

it("restores a removed widget with its saved look", () => {
  const saved = updateIssueWidget(BASIC_ISSUE_LAYOUT, "status", {
    size: "W",
    accent: "red",
  });
  const removed = {
    ...saved,
    fields: saved.fields.filter(({ field }) => field !== "status"),
  };
  expect(
    widgetOf(restoreIssueLayoutField(removed, "status", saved), "status"),
  ).toEqual(widgetOf(saved, "status"));
});

it("lays a property group out and keeps that", () => {
  const grouped = groupIssueLayoutProperties(
    BASIC_ISSUE_LAYOUT,
    "priority",
    "type",
  );
  const changed = updateIssuePropertyGroup(grouped, "g1", {
    columns: 2,
    labels: "hidden",
    dividers: true,
  });
  expect(changed.propertyGroups?.g1).toEqual({
    orientation: "vertical",
    columns: 2,
    labels: "hidden",
    dividers: true,
  });
  expect(issueLayoutSchema.parse(changed).propertyGroups).toEqual(
    changed.propertyGroups,
  );
  expect(sameIssueLayout(changed, grouped)).toBe(false);
  const reset = updateIssuePropertyGroup(changed, "g1", {
    columns: undefined,
    labels: undefined,
    dividers: undefined,
  });
  expect(sameIssueLayout(reset, grouped)).toBe(true);
});

it("styles a tab group, keeps that and forgets it when reset", () => {
  const changed = updateIssueTabGroup(BASIC_ISSUE_LAYOUT, "discussion", {
    style: "pills",
    stretch: true,
    accent: "teal",
  });
  expect(changed.tabLooks).toEqual({
    discussion: { style: "pills", stretch: true, accent: "teal" },
  });
  expect(issueLayoutSchema.parse(changed).tabLooks).toEqual(changed.tabLooks);
  expect(sameIssueLayout(changed, BASIC_ISSUE_LAYOUT)).toBe(false);
  const reset = updateIssueTabGroup(changed, "discussion", {
    style: undefined,
    stretch: undefined,
    accent: undefined,
  });
  expect(reset.tabLooks).toBeUndefined();
});

it("does not hand a new tab group the look of an old one", () => {
  const stale = {
    ...BASIC_ISSUE_LAYOUT,
    tabLooks: { "tab:description": { style: "pills" as const } },
  };
  expect(nextIssueLayoutTab(stale, "description")).not.toBe("tab:description");
});

it("colours single parts, keeps them and forgets them when reset", () => {
  expect(issueWidgetColorParts("title")).toEqual(["textColor"]);
  expect(issueWidgetColorParts("status")).toEqual([
    "titleColor",
    "iconColor",
    "textColor",
  ]);
  const colored = updateIssueWidget(BASIC_ISSUE_LAYOUT, "status", {
    titleColor: "red",
    textColor: "teal",
  });
  expect(widgetOf(colored, "status")).toMatchObject({
    titleColor: "red",
    textColor: "teal",
  });
  expect(widgetOf(issueLayoutSchema.parse(colored), "status")).toEqual(
    widgetOf(colored, "status"),
  );
  expect(sameIssueLayout(colored, BASIC_ISSUE_LAYOUT)).toBe(false);
  const reset = updateIssueWidget(colored, "status", {
    titleColor: undefined,
    textColor: undefined,
  });
  expect(sameIssueLayout(reset, BASIC_ISSUE_LAYOUT)).toBe(true);
});

it("gives a tab group a title colour but no icon or text colour", () => {
  const changed = updateIssueTabGroup(BASIC_ISSUE_LAYOUT, "discussion", {
    titleColor: "pink",
  });
  expect(changed.tabLooks).toEqual({ discussion: { titleColor: "pink" } });
  expect(issueLayoutSchema.parse(changed).tabLooks).toEqual(changed.tabLooks);
});

it("keeps a group's icon and drops one it does not offer", () => {
  const grouped = groupIssueLayoutProperties(
    BASIC_ISSUE_LAYOUT,
    "status",
    "type",
  );
  const changed = updateIssuePropertyGroup(grouped, "g1", {
    icon: "lucide:zap",
  });
  expect(issueLayoutSchema.parse(changed).propertyGroups?.g1.icon).toBe(
    "lucide:zap",
  );
  expect(sameIssueLayout(changed, grouped)).toBe(false);
  const unknown = {
    ...changed,
    propertyGroups: {
      g1: { orientation: "vertical", icon: "lucide:nope" },
    },
  };
  expect(
    issueLayoutSchema.parse(unknown).propertyGroups?.g1.icon,
  ).toBeUndefined();
});

it("shows tab icons for the discussion and where a bar asks for them", () => {
  expect(issueTabGroupShowsIcons(undefined, ["comments", "activity"])).toBe(
    true,
  );
  expect(issueTabGroupShowsIcons(undefined, ["tab:project"])).toBe(true);
  const plain = ["tab:description", "tab:attachments"] as const;
  expect(issueTabGroupShowsIcons(undefined, plain)).toBe(false);
  expect(issueTabGroupShowsIcons({ icons: "shown" }, plain)).toBe(true);
  expect(issueTabGroupShowsIcons({ icons: "hidden" }, ["comments"])).toBe(
    false,
  );
  const changed = updateIssueTabGroup(BASIC_ISSUE_LAYOUT, "discussion", {
    icons: "hidden",
  });
  expect(issueLayoutSchema.parse(changed).tabLooks).toEqual(changed.tabLooks);
});

const regionsOf = (layout: IssueLayout, ...names: string[]) =>
  names.map((name) => widgetOf(layout, name)?.region);

it("turns the last tab of a group back into a widget, in place", () => {
  const tabbed = groupIssueLayoutFields(
    BASIC_ISSUE_LAYOUT,
    "relations",
    "subIssues",
  );
  expect(issueLayoutTabGroups(tabbed)).toHaveLength(2);

  // The group's first field leaves: the other one stays where the group was.
  const moved = moveIssueLayoutField(tabbed, "subIssues", "sidebar");
  expect(regionsOf(moved, "subIssues", "relations")).toEqual([
    "sidebar",
    "main",
  ]);
  expect(issueLayoutTabGroups(moved)).toHaveLength(1);
  expect(regionOf(moved, "main")).toEqual([
    "title",
    "description",
    "parent",
    "relations",
    "attachments",
  ]);
});

it("starts with the parent as a quiet banner of its own", () => {
  const parent = BASIC_ISSUE_LAYOUT.fields.find(
    ({ field }) => field === "parent",
  );
  expect(parent).toMatchObject({
    region: "main",
    config: { view: "banner" },
  });
  expect(issueLayoutSchema.parse(BASIC_ISSUE_LAYOUT)).toEqual(
    BASIC_ISSUE_LAYOUT,
  );
  expect(isIssueCardWidget("parent", undefined)).toBe(true);
  expect(isIssueCardWidget("parent", { view: "list" })).toBe(false);
});

it("keeps the tabs while two of them remain", () => {
  const two = groupIssueLayoutFields(
    BASIC_ISSUE_LAYOUT,
    "relations",
    "subIssues",
  );
  const three = groupIssueLayoutFields(two, "attachments", "subIssues");
  const moved = moveIssueLayoutField(three, "subIssues", "sidebar");
  expect(issueLayoutTabGroups(moved)[0].tabs).toHaveLength(2);
});

it("gives comments their own tab back after they have left it", () => {
  const out = moveIssueLayoutField(BASIC_ISSUE_LAYOUT, "comments", "main");
  const tab = nextIssueLayoutTab(out, "comments");
  expect(tab).toBe("comments");
  const back = addIssueLayoutTab(out, "comments", tab);
  expect(widgetOf(back, "comments")?.region).toBe("comments");
  expect(issueLayoutTabGroups(back).at(-1)?.tabs).toContain("comments");
  // Still held by the default layout, the next one needs a number.
  expect(nextIssueLayoutTab(BASIC_ISSUE_LAYOUT, "comments")).toBe(
    "tab:comments:2",
  );
});

/** Description and attachments as tabs inside the main column. */
const inlineTabs = () =>
  groupIssueLayoutFields(BASIC_ISSUE_LAYOUT, "attachments", "description");
const tabsOf = (layout: IssueLayout, id: string) =>
  issueLayoutTabGroups(layout).find((group) => group.id === id)?.tabs;

it("moves a tab from the discussion into an inline group", () => {
  const moved = moveIssueTabToGroup(
    inlineTabs(),
    "activity",
    "tab:description",
    "tab:attachments",
  );
  expect(tabsOf(moved, "tab:description")).toEqual([
    "tab:description",
    "activity",
    "tab:attachments",
  ]);
  expect(tabsOf(moved, "discussion")).toEqual(["comments"]);
  expect(issueLayoutSchema.parse(moved)).toEqual(moved);
});

it("moves a tab into the discussion and dissolves a lone leftover", () => {
  const moved = moveIssueTabToGroup(
    inlineTabs(),
    "tab:attachments",
    "discussion",
    "activity",
  );
  expect(tabsOf(moved, "discussion")).toEqual([
    "comments",
    "tab:attachments",
    "activity",
  ]);
  expect(issueLayoutTabGroups(moved)).toHaveLength(1);
  expect(widgetOf(moved, "description")?.region).toBe("main");
});

it("moves a tab between two inline groups, which stay where they are", () => {
  const two = groupIssueLayoutFields(inlineTabs(), "relations", "subIssues");
  const three = moveIssueTabToGroup(two, "activity", "tab:description");
  const moved = moveIssueTabToGroup(three, "tab:description", "tab:subIssues");
  expect(tabsOf(moved, "tab:subIssues")).toContain("tab:description");
  expect(tabsOf(moved, "tab:description")).toEqual([
    "tab:attachments",
    "activity",
  ]);
  // Same order of the groups in the main column as before.
  const anchors = (layout: IssueLayout) =>
    issueLayoutTabGroups(layout)
      .filter(({ id }) => id !== "discussion")
      .map(({ id, tabs }) => ({
        id,
        at: layout.fields.findIndex(({ region }) =>
          tabs.includes(region as never),
        ),
      }))
      .sort((a, b) => a.at - b.at)
      .map(({ id }) => id);
  expect(anchors(moved)).toEqual(anchors(three));
});

it("offers the dashboard's styles and drops the old card", () => {
  const filled = updateIssueWidget(BASIC_ISSUE_LAYOUT, "status", {
    background: "fill",
  });
  expect(widgetOf(issueLayoutSchema.parse(filled), "status")).toMatchObject({
    background: "fill",
  });
  const old = {
    ...BASIC_ISSUE_LAYOUT,
    fields: BASIC_ISSUE_LAYOUT.fields.map((entry) =>
      entry.field === "status" ? { ...entry, background: "plain" } : entry,
    ),
  };
  expect(
    widgetOf(issueLayoutSchema.parse(old), "status")?.background,
  ).toBeUndefined();
});

it("holds several dividers, up to the limit, and keeps them when stored", () => {
  let layout = BASIC_ISSUE_LAYOUT;
  for (let index = 0; index < ISSUE_DIVIDER_MAX + 2; index += 1)
    layout = addIssueDivider(layout, "sidebar");
  const dividers = layout.fields.filter(
    ({ field }) => issueLayoutFieldKind(field) === "structure",
  );
  expect(dividers).toHaveLength(ISSUE_DIVIDER_MAX);
  expect(isIssueLayoutFieldVisible("divider-1", new Set())).toBe(true);

  const named = updateIssueWidget(layout, "divider-1", { title: "Planung" });
  const stored = issueLayoutSchema.parse(JSON.parse(JSON.stringify(named)));
  expect(stored.fields.find(({ field }) => field === "divider-1")).toEqual({
    field: "divider-1",
    region: "sidebar",
    title: "Planung",
  });
  expect(sameIssueLayout(layout, named)).toBe(false);
});

it("keeps dividers out of tabs", () => {
  const layout = addIssueDivider(BASIC_ISSUE_LAYOUT);
  expect(moveIssueLayoutField(layout, "divider-1", "comments")).toBe(layout);
  expect(addIssueLayoutTab(layout, "divider-1", "tab:description")).toBe(
    layout,
  );
  expect(groupIssueLayoutFields(layout, "divider-1", "description")).toBe(
    layout,
  );
});

it("creates a group from picked properties and widgets, including hidden ones", () => {
  const without = {
    ...BASIC_ISSUE_LAYOUT,
    fields: BASIC_ISSUE_LAYOUT.fields.filter(
      ({ field }) => field !== "priority",
    ),
  };
  const layout = createIssuePropertyGroup(without, [
    "status",
    "description",
    "priority",
  ]);
  const members = layout.fields.filter(({ group }) => group === "g1");
  expect(members.map(({ field }) => field)).toEqual([
    "status",
    "description",
    "priority",
  ]);
  expect(members.every(({ region }) => region === "sidebar")).toBe(true);
  expect(layout.propertyGroups?.g1?.orientation).toBe("vertical");
});

it("starts a group with a fresh widget that has no saved placement", () => {
  const layout = createIssuePropertyGroup(BASIC_ISSUE_LAYOUT, [
    "note-1",
    "status",
  ]);
  expect(regionOf(layout, "main").slice(-2)).toEqual([
    "note-1@g1",
    "status@g1",
  ]);
  expect(issueLayoutSchema.parse(layout).propertyGroups?.g1?.orientation).toBe(
    "horizontal",
  );
});

it("moves a content widget into an existing group and back out", () => {
  const grouped = createIssuePropertyGroup(BASIC_ISSUE_LAYOUT, ["description"]);
  const joined = moveIssueLayoutField(
    grouped,
    "attachments",
    "main",
    "description",
    "g1",
  );
  expect(regionOf(joined, "main").slice(0, 3)).toEqual([
    "title",
    "attachments@g1",
    "description@g1",
  ]);
  const left = moveIssueLayoutField(
    joined,
    "attachments",
    "main",
    undefined,
    null,
  );
  expect(
    left.fields.find(({ field }) => field === "attachments")?.group,
  ).toBeUndefined();
});

it("creates one tab group from picked content, in the picked order", () => {
  const layout = createIssueTabs(BASIC_ISSUE_LAYOUT, [
    "description",
    "attachments",
    "comments",
  ]);
  const inline = issueLayoutTabGroups(layout).filter(
    ({ id }) => id !== "discussion",
  );
  expect(inline).toHaveLength(1);
  expect(inline[0].tabs).toEqual([
    "tab:description",
    "tab:attachments",
    "comments",
  ]);
  expect(createIssueTabs(BASIC_ISSUE_LAYOUT, ["description"])).toBe(
    BASIC_ISSUE_LAYOUT,
  );
});

it("stores added widgets with their content, also as tabs", () => {
  const note = nextIssueCustomField(BASIC_ISSUE_LAYOUT, "note");
  expect(note).toBe("note-1");
  let layout = addIssueWidget(BASIC_ISSUE_LAYOUT, "note-1");
  layout = addIssueWidget(layout, "blockers");
  expect(addIssueWidget(layout, "blockers")).toBe(layout);
  expect(nextIssueCustomField(layout, "note")).toBe("note-2");

  const written = updateIssueWidget(layout, "note-1", {
    config: { text: "Definition of done" },
  });
  expect(sameIssueLayout(layout, written)).toBe(false);
  // Changing the look keeps the content.
  const painted = updateIssueWidget(written, "note-1", { accent: "red" });
  const tabbed = createIssueTabs(painted, ["note-1", "blockers"]);
  const stored = issueLayoutSchema.parse(JSON.parse(JSON.stringify(tabbed)));
  expect(stored.fields.find(({ field }) => field === "note-1")).toEqual({
    field: "note-1",
    region: "tab:note-1",
    accent: "red",
    config: { text: "Definition of done" },
  });
  expect(issueLayoutTabs(stored)).toContain("tab:blockers");
  expect(sameIssueLayout(tabbed, stored)).toBe(true);
});

it("drops addresses that are not plain web ones", () => {
  const stored = issueLayoutSchema.parse({
    fields: [
      {
        field: "links-1",
        region: "main",
        config: { links: [{ label: "x", url: "javascript:alert(1)" }] },
      },
      {
        field: "embed-1",
        region: "main",
        config: { url: "http://example.com/", embed: "image" },
      },
    ],
  });
  const config = (field: string) =>
    stored.fields.find((entry) => entry.field === field)?.config;
  expect(config("links-1")).toBeUndefined();
  expect(config("embed-1")).toEqual({ embed: "image" });
});

it("offers insights only while the project shows what they are about", () => {
  expect(isIssueLayoutFieldVisible("countdown", new Set())).toBe(false);
  expect(isIssueLayoutFieldVisible("countdown", new Set(["dueDate"]))).toBe(
    true,
  );
  expect(isIssueLayoutFieldVisible("note-1", new Set())).toBe(true);
});

it("stores the title's extras only while they are on", () => {
  expect(cleanIssueWidgetConfig({ path: true, progress: undefined })).toEqual({
    path: true,
  });
  const on = updateIssueWidget(BASIC_ISSUE_LAYOUT, "title", {
    config: { path: true },
  });
  expect(on.fields.find((e) => e.field === "title")?.config).toEqual({
    path: true,
  });
});

it("keeps what the blocker banner warns about, and drops unknown values", () => {
  expect(cleanIssueWidgetConfig({ view: "banner", warn: "waiting" })).toEqual({
    view: "banner",
    warn: "waiting",
  });
  expect(
    issueWidgetConfigSchema.parse({ view: "banner", warn: "nonsense" }).warn,
  ).toBeUndefined();
});

it("keeps a background colour of its own, and drops it again", () => {
  const colour = (layout: typeof BASIC_ISSUE_LAYOUT) =>
    issueLayoutSchema
      .parse(JSON.parse(JSON.stringify(layout)))
      .fields.find((entry) => entry.field === "title")?.backgroundColor;
  const own = updateIssueWidget(BASIC_ISSUE_LAYOUT, "title", {
    background: "fill",
    backgroundColor: "red",
  });
  expect(colour(own)).toBe("red");
  expect(
    colour(updateIssueWidget(own, "title", { backgroundColor: undefined })),
  ).toBeUndefined();
});

it("keeps the neutral on-surface colour", () => {
  const neutral = updateIssueWidget(BASIC_ISSUE_LAYOUT, "title", {
    accent: "onSurface",
  });
  expect(
    issueLayoutSchema
      .parse(JSON.parse(JSON.stringify(neutral)))
      .fields.find((entry) => entry.field === "title")?.accent,
  ).toBe("onSurface");
});

it("names the colour a widget without an accent is drawn in", () => {
  expect(issueShownAccent(undefined)).toBe("onSurface");
  expect(issueShownAccent("tint")).toBe("gray");
  expect(issueShownAccent("gradient")).toBe("gray");
  expect(issueShownAccent("fill")).toBe("blue");
  expect(issueShownAccent("fill", "orange")).toBe("orange");
});

it("keeps a gradient's second colour and a lowered opacity", () => {
  const look = (patch: { backgroundOpacity?: number }) =>
    updateIssueWidget(BASIC_ISSUE_LAYOUT, "title", {
      background: "gradient",
      gradientColor: "red",
      ...patch,
    });
  const title = (layout: typeof BASIC_ISSUE_LAYOUT) =>
    issueLayoutSchema
      .parse(JSON.parse(JSON.stringify(layout)))
      .fields.find((entry) => entry.field === "title");
  expect(title(look({ backgroundOpacity: 40 }))).toMatchObject({
    gradientColor: "red",
    backgroundOpacity: 40,
  });
  // Full strength is the default and isn't stored.
  expect(
    title(look({ backgroundOpacity: 100 }))?.backgroundOpacity,
  ).toBeUndefined();
  expect(
    title(look({ backgroundOpacity: 5 }))?.backgroundOpacity,
  ).toBeUndefined();
});

it("keeps the strength of a gradient's end apart from its start's", () => {
  const layout = updateIssueWidget(BASIC_ISSUE_LAYOUT, "title", {
    background: "gradient",
    gradientColor: "red",
    gradientOpacity: 50,
  });
  const title = issueLayoutSchema
    .parse(JSON.parse(JSON.stringify(layout)))
    .fields.find((entry) => entry.field === "title");
  expect(title?.gradientOpacity).toBe(50);
  expect(title?.backgroundOpacity).toBeUndefined();
});

it("colours a divider by its accent only and stores a wider spacing", () => {
  expect(issueWidgetColorParts("divider-1")).toEqual([]);
  expect(cleanIssueWidgetConfig({ spacing: "wide" })).toEqual({
    spacing: "wide",
  });
});

it("stores a divider's line style and drops an unknown one", () => {
  expect(cleanIssueWidgetConfig({ line: "dashed" })).toEqual({
    line: "dashed",
  });
  expect(issueWidgetConfigSchema.parse({ line: "wavy" }).line).toBeUndefined();
});

it("draws the details as a card only when asked", () => {
  expect(isIssueCardWidget("created", undefined)).toBe(false);
  expect(isIssueCardWidget("created", { view: "card" })).toBe(true);
});

it("keeps a property group's card style and takes it back", () => {
  const grouped = groupIssueLayoutProperties(
    BASIC_ISSUE_LAYOUT,
    "status",
    "type",
  );
  const card = updateIssuePropertyGroup(grouped, "g1", { view: "card" });
  expect(
    issueLayoutSchema.parse(JSON.parse(JSON.stringify(card))).propertyGroups?.g1
      ?.view,
  ).toBe("card");
  expect(
    updateIssuePropertyGroup(card, "g1", { view: undefined }).propertyGroups?.g1
      ?.view,
  ).toBeUndefined();
});

it("draws the description as a card only when asked", () => {
  expect(isIssueCardWidget("description", undefined)).toBe(false);
  expect(isIssueCardWidget("description", { view: "card" })).toBe(true);
});

it("draws the attachments as a card only when asked", () => {
  expect(isIssueCardWidget("attachments", undefined)).toBe(false);
  expect(isIssueCardWidget("attachments", { view: "card" })).toBe(true);
});

it("offers standard and card on every widget but the title, dividers and the row widgets", () => {
  for (const field of [
    "status",
    "dueDate",
    "activity",
    "progress",
    "people",
    "note-1",
    "kpi-2",
    "description",
  ]) {
    expect(hasIssueWidgetView(field)).toBe(true);
    expect(isIssueCardWidget(field, undefined)).toBe(false);
    expect(isIssueCardWidget(field, { view: "card" })).toBe(true);
  }
  for (const field of ["title", "divider-1", "blockers", "parent"])
    expect(hasIssueWidgetView(field)).toBe(false);
  expect(isIssueCardWidget("title", { view: "card" })).toBe(false);
  expect(isIssueCardWidget("divider-1", { view: "card" })).toBe(false);
});

it("draws a single value as a card when asked, and keeps its colour choice", () => {
  expect(isIssueCardWidget("status", undefined)).toBe(false);
  expect(isIssueCardWidget("status", { view: "card" })).toBe(true);
  expect(cleanIssueWidgetConfig({ view: "card", valueColor: true })).toEqual({
    view: "card",
    valueColor: true,
  });
});

it("shows a value's own symbol in the card's tile only where it has one", () => {
  for (const field of ["type", "status", "priority", "assignee"])
    expect(hasIssueValueIcon(field)).toBe(true);
  for (const field of ["dueDate", "storyPoints", "labels"])
    expect(hasIssueValueIcon(field)).toBe(false);
  expect(cleanIssueWidgetConfig({ view: "card", heroIcon: true })).toEqual({
    view: "card",
    heroIcon: true,
  });
});

it("offers a value's own colour only where the value has one", () => {
  for (const field of ["type", "status", "priority", "dueDate"])
    expect(hasIssueValueColor(field)).toBe(true);
  for (const field of ["assignee", "storyPoints", "labels", "note-1"])
    expect(hasIssueValueColor(field)).toBe(false);
});

it("puts the plain card only around widgets without one of their own", () => {
  expect(hasOwnIssueCard("comments")).toBe(true);
  expect(hasOwnIssueCard("blockers")).toBe(true);
  expect(hasOwnIssueCard("status")).toBe(false);
  expect(hasOwnIssueCard("note-1")).toBe(false);
});

it("draws the comments as a card only when asked", () => {
  expect(isIssueCardWidget("comments", undefined)).toBe(false);
  expect(isIssueCardWidget("comments", { view: "card" })).toBe(true);
});

it("stores the comment widget's card, view, replies and full text", () => {
  const config = {
    view: "card",
    feed: "timeline",
    replies: "all",
    fullText: true,
  } as const;
  expect(cleanIssueWidgetConfig(config)).toEqual(config);
  expect(
    issueWidgetConfigSchema.parse({ view: "thread", replies: "some" }),
  ).toEqual({});
});

it("reads the comment view, also where it shared the card's key", () => {
  expect(issueCommentView(undefined)).toBe("threads");
  expect(issueCommentView({ view: "card" })).toBe("threads");
  expect(issueCommentView({ view: "card", feed: "cards" })).toBe("cards");
  expect(issueCommentView({ view: "timeline" })).toBe("timeline");
});

it("reads the list style, also where it shared the card's key", () => {
  expect(issueListStyle(undefined)).toBe("modern");
  expect(issueListStyle({ view: "card" })).toBe("modern");
  expect(issueListStyle({ view: "table" })).toBe("classic");
  expect(issueListStyle({ view: "card", list: "classic" })).toBe("classic");
  expect(cleanIssueWidgetConfig({ view: "card", list: "classic" })).toEqual({
    view: "card",
    list: "classic",
  });
});

it("stores the labels widget's look and symbol, and draws it as a card on request", () => {
  expect(
    cleanIssueWidgetConfig({
      view: "card",
      look: "outline",
      symbol: "tag",
      shape: "square",
      chipSize: "large",
    }),
  ).toEqual({
    view: "card",
    look: "outline",
    symbol: "tag",
    shape: "square",
    chipSize: "large",
  });
  expect(
    issueWidgetConfigSchema.parse({
      look: "neon",
      symbol: "star",
      shape: "oval",
      chipSize: "huge",
    }),
  ).toEqual({});
  expect(isIssueCardWidget("labels", undefined)).toBe(false);
  expect(isIssueCardWidget("labels", { view: "card" })).toBe(true);
});

describe("a property group's members from its settings", () => {
  const grouped = groupIssueLayoutProperties(
    BASIC_ISSUE_LAYOUT,
    "status",
    "type",
  );
  const members = (layout: IssueLayout) =>
    layout.fields.filter((entry) => entry.group === "g1").map((e) => e.field);

  it("puts a copy in as the last member, in the group's region; the original stays", () => {
    const added = addIssuePropertyToGroup(grouped, "priority", "g1");
    expect(members(added)).toEqual([...members(grouped), "priority-2"]);
    const region = added.fields.find((e) => e.field === "type")?.region;
    expect(added.fields.find((e) => e.field === "priority-2")?.region).toBe(
      region,
    );
    expect(added.fields.find((e) => e.field === "priority")).toEqual(
      grouped.fields.find((e) => e.field === "priority"),
    );
    expect(addIssuePropertyToGroup(grouped, "title", "g1")).toBe(grouped);
    expect(addIssuePropertyToGroup(added, "priority-2", "g1")).toBe(added);
  });

  it("copies a content widget with its own content into the group", () => {
    const source = issueLayoutSchema.parse({
      ...grouped,
      fields: [
        ...grouped.fields,
        { field: "notice-1", region: "main", config: { text: "Hinweis" } },
      ],
    });
    const added = addIssuePropertyToGroup(source, "notice-1", "g1");
    expect(members(added)).toEqual([...members(source), "notice-2"]);
    expect(widgetOf(added, "notice-2")?.config?.text).toBe("Hinweis");
    expect(widgetOf(added, "notice-1")?.group).toBeUndefined();
    expect(issueLayoutSchema.parse(added).fields).toEqual(added.fields);
  });

  it("brings a removed property back into the group", () => {
    const removed = {
      ...grouped,
      fields: grouped.fields.filter((e) => e.field !== "priority"),
    };
    const added = addIssuePropertyToGroup(removed, "priority", "g1");
    expect(members(added).at(-1)).toBe("priority");
  });

  it("takes a property out, keeps it after the group, and keeps the last one", () => {
    const three = addIssuePropertyToGroup(grouped, "priority", "g1");
    const out = removeIssuePropertyFromGroup(three, "priority-2");
    expect(members(out)).toEqual(members(grouped));
    const fields = out.fields.map((e) => e.field);
    expect(fields.indexOf("priority-2")).toBe(
      fields.indexOf(members(out).at(-1) as IssueLayoutField) + 1,
    );
    const one = removeIssuePropertyFromGroup(grouped, members(grouped)[0]);
    expect(removeIssuePropertyFromGroup(one, members(one)[0])).toBe(one);
  });

  it("moves a member one place within the group", () => {
    const [first, second] = members(grouped);
    expect(members(stepIssuePropertyInGroup(grouped, second, -1))).toEqual([
      second,
      first,
    ]);
    expect(stepIssuePropertyInGroup(grouped, first, -1)).toBe(grouped);
  });
});

it("moves a whole tab group, its fields together, in the main column", () => {
  const tabbed = createIssueTabs(BASIC_ISSUE_LAYOUT, [
    "description",
    "attachments",
  ]);
  const id = Object.keys(tabbed.tabGroups ?? {})[0] as IssueLayoutTab;
  const tabs = tabbed.tabGroups?.[id] ?? [];
  const inGroup = (layout: IssueLayout) =>
    layout.fields
      .filter((e) => isIssueLayoutTab(e.region) && tabs.includes(e.region))
      .map((e) => e.field);
  const order = (layout: IssueLayout) => layout.fields.map((e) => e.field);
  const before = tabbed.fields.find(
    (e) => e.region === "main" && e.field !== "title",
  )?.field;
  expect(before).toBeDefined();
  const moved = moveIssueTabGroup(tabbed, id, "title");
  const first = order(moved).indexOf(inGroup(moved)[0]);
  // Right before the title, every field of its tabs in one run.
  expect(order(moved).indexOf("title")).toBe(first + inGroup(moved).length);
  expect(inGroup(moved)).toEqual(inGroup(tabbed));
  // To the end without a field to stand before.
  const last = moveIssueTabGroup(tabbed, id);
  expect(order(last).slice(-inGroup(last).length)).toEqual(inGroup(tabbed));
  // Onto itself: nothing changes.
  expect(moveIssueTabGroup(tabbed, id, inGroup(tabbed)[0])).toBe(tabbed);
});

it("gives a tab a symbol of its own, keeps it, and drops what doesn't hold", () => {
  const tabbed = createIssueTabs(BASIC_ISSUE_LAYOUT, [
    "description",
    "attachments",
  ]);
  const id = Object.keys(tabbed.tabGroups ?? {})[0] as IssueLayoutTab;
  const [first] = tabbed.tabGroups?.[id] ?? [];
  const iconed = setIssueLayoutTabIcon(tabbed, first, "lucide:star");
  expect(iconed.tabIcons?.[first]).toBe("lucide:star");
  expect(sameIssueLayout(iconed, tabbed)).toBe(false);
  // Back to its field's symbol: nothing stored.
  expect(
    setIssueLayoutTabIcon(iconed, first, undefined).tabIcons,
  ).toBeUndefined();
  // Read back: a known symbol stays; an unknown one, or one of a tab that
  // holds nothing, is dropped instead of the layout.
  const stored = JSON.parse(JSON.stringify(iconed));
  expect(issueLayoutSchema.parse(stored).tabIcons?.[first]).toBe("lucide:star");
  const odd = {
    ...stored,
    tabIcons: { [first]: "lucide:nope", "tab:gone": "lucide:star" },
  };
  expect(issueLayoutSchema.parse(odd).tabIcons).toBeUndefined();
});

describe("the details widget, split into its values", () => {
  const stored = (fields: unknown[], extra: object = {}) => ({
    fields: [{ field: "title", region: "main" }, ...fields],
    ...extra,
  });
  const fieldsOf = (layout: IssueLayout) =>
    layout.fields.map(({ field, region }) => `${field}@${region}`);

  it("puts the four values where the widget was, with its area, group and look", () => {
    const parsed = issueLayoutSchema.parse(
      stored(
        [
          { field: "status", region: "sidebar", group: "g1" },
          {
            field: "details",
            region: "sidebar",
            group: "g1",
            size: "W",
            title: "Details",
            background: "tint",
            config: { view: "card" },
          },
          { field: "labels", region: "sidebar" },
        ],
        { propertyGroups: { g1: { orientation: "vertical" } } },
      ),
    );
    expect(fieldsOf(parsed)).toEqual(
      expect.arrayContaining([
        "status@sidebar",
        "project@sidebar",
        "creator@sidebar",
        "created@sidebar",
        "updated@sidebar",
        "labels@sidebar",
      ]),
    );
    const project = parsed.fields.find((e) => e.field === "project");
    expect(project?.group).toBe("g1");
    expect(project?.background).toBe("tint");
    expect(project?.config).toEqual({ view: "card" });
    // Its size and name stay behind.
    expect(project?.size).toBeUndefined();
    expect(project?.title).toBeUndefined();
    const order = parsed.fields.map((e) => e.field);
    expect(order.indexOf("project")).toBe(order.indexOf("status") + 1);
    expect(order.indexOf("labels")).toBe(order.indexOf("updated") + 1);
  });

  it("keeps a value the layout already holds, and the tab the widget had", () => {
    const parsed = issueLayoutSchema.parse(
      stored(
        [
          { field: "created", region: "main" },
          { field: "details", region: "tab:details" },
          { field: "description", region: "tab:description" },
        ],
        {
          tabOrder: ["tab:details", "tab:description"],
          tabGroups: { "tab:details": ["tab:details", "tab:description"] },
          tabNames: { "tab:details": "Herkunft" },
        },
      ),
    );
    expect(parsed.fields.filter((e) => e.field === "created")).toHaveLength(1);
    expect(parsed.fields.find((e) => e.field === "created")?.region).toBe(
      "main",
    );
    expect(parsed.fields.find((e) => e.field === "project")?.region).toBe(
      "tab:project",
    );
    expect(parsed.tabNames?.["tab:project" as IssueLayoutTab]).toBe("Herkunft");
    expect(parsed.tabGroups?.["tab:project" as IssueLayoutTab]).toEqual([
      "tab:project",
      "tab:description",
    ]);
  });

  it("shows the values on every project and puts them in the default sidebar", () => {
    for (const field of [
      "project",
      "creator",
      "created",
      "updated",
      "updatedBy",
    ] as const) {
      expect(isIssueLayoutFieldVisible(field, new Set())).toBe(true);
      expect(
        BASIC_ISSUE_LAYOUT.fields.find((e) => e.field === field)?.region,
      ).toBe("sidebar");
    }
  });
});

it("keeps a vertical group's row height, normal unless chosen", () => {
  const grouped = groupIssueLayoutProperties(
    BASIC_ISSUE_LAYOUT,
    "status",
    "type",
  );
  const compact = updateIssuePropertyGroup(grouped, "g1", {
    orientation: "vertical",
    density: "compact",
  });
  const read = issueLayoutSchema.parse(JSON.parse(JSON.stringify(compact)));
  expect(read.propertyGroups?.g1?.density).toBe("compact");
  expect(sameIssueLayout(compact, grouped)).toBe(false);
  const normal = updateIssuePropertyGroup(compact, "g1", {
    density: undefined,
  });
  expect(normal.propertyGroups?.g1?.density).toBeUndefined();
  // An unknown height falls back to normal, not the layout.
  const odd = JSON.parse(JSON.stringify(compact));
  odd.propertyGroups.g1.density = "huge";
  expect(
    issueLayoutSchema.parse(odd).propertyGroups?.g1?.density,
  ).toBeUndefined();
});

describe("the note's settings", () => {
  it("keeps its look and drops what it doesn't know", () => {
    const kept: IssueWidgetConfig = {
      text: "- [ ] done",
      noteStyle: "callout",
      noteSize: "large",
      noteIcon: "lucide:triangle-alert",
    };
    expect(cleanIssueWidgetConfig(kept)).toEqual(kept);
    expect(
      issueWidgetConfigSchema.parse({
        noteStyle: "plain",
        noteSize: "huge",
        noteIcon: "lucide:skull",
      }),
    ).toEqual({});
  });
});

describe("the progress widget's settings", () => {
  it("keeps a chosen colour, shape and figure, and drops the rest", () => {
    const kept: IssueWidgetConfig = {
      barColor: "purple",
      barStatus: true,
      barStyle: "ring",
      barSize: "thick",
      progressFigure: "percent",
      timeFigure: "current",
      peopleView: "tiles",
      withEditors: true,
      sources: ["labels", "type"],
      listSize: 10,
      withClosed: true,
      noLegend: true,
    };
    expect(issueWidgetConfigSchema.parse(kept)).toEqual(kept);
    // The defaults (and anything unknown) aren't stored.
    expect(
      issueWidgetConfigSchema.parse({
        barColor: "status",
        barStatus: false,
        barStyle: "bar",
        barSize: "normal",
        progressFigure: "fraction",
        timeFigure: "total",
      }),
    ).toEqual({});
  });
});

describe("the issue list's sources", () => {
  it("reads the older single source, and lets the latest stand alone", () => {
    expect(issueListSources(undefined)).toEqual(["labels"]);
    expect(issueListSources({ source: "assignee" })).toEqual(["assignee"]);
    expect(issueListSources({ sources: ["type", "status"] })).toEqual([
      "type",
      "status",
    ]);
    expect(issueListSources({ sources: ["labels", "project"] })).toEqual([
      "project",
    ]);
  });
});

describe("the discussion while arranging", () => {
  it("becomes a group of its own and is the same layout as before", () => {
    const layout = withDiscussionGroup(BASIC_ISSUE_LAYOUT);
    expect(layout.tabGroups?.comments).toEqual(["comments", "activity"]);
    expect(sameIssueLayout(layout, BASIC_ISSUE_LAYOUT)).toBe(true);
    // Idempotent.
    expect(withDiscussionGroup(layout)).toEqual(layout);
  });

  it("keeps the look it had and its place last", () => {
    const layout = withDiscussionGroup({
      ...BASIC_ISSUE_LAYOUT,
      tabLooks: { discussion: { style: "segmented" } },
    });
    expect(layout.tabLooks).toEqual({ comments: { style: "segmented" } });
    expect(layout.fields.at(-1)?.region).toBe("activity");
  });

  it("can be dissolved into the main column, in order, where it stood", () => {
    const layout = dissolveIssueTabGroup(
      withDiscussionGroup(BASIC_ISSUE_LAYOUT),
      "comments",
    );
    const tail = layout.fields.slice(-2);
    expect(tail.map(({ field }) => field)).toEqual(["comments", "activity"]);
    expect(tail.every(({ region }) => region === "main")).toBe(true);
    expect(layout.tabGroups?.comments).toBeUndefined();
    expect(issueLayoutTabs(layout)).toEqual([]);
  });
});

describe("taking comments and activity off", () => {
  it("is allowed, and only the title stays", () => {
    expect(isProtectedIssueLayoutField("title")).toBe(true);
    expect(isProtectedIssueLayoutField("comments")).toBe(false);
    expect(isProtectedIssueLayoutField("activity")).toBe(false);
  });

  it("is remembered, so loading doesn't bring them back", () => {
    const removed = removeIssueLayoutField(
      withDiscussionGroup(BASIC_ISSUE_LAYOUT),
      "activity",
    );
    expect(removed.fields.some(({ field }) => field === "activity")).toBe(
      false,
    );
    // The comments are alone now: no bar, no group, in the main column.
    expect(
      removed.fields.find(({ field }) => field === "comments")?.region,
    ).toBe("main");
    const loaded = issueLayoutSchema.parse(JSON.parse(JSON.stringify(removed)));
    expect(loaded.fields.some(({ field }) => field === "activity")).toBe(false);
    expect(loaded.noDiscussion).toEqual(["activity"]);
  });

  it("returns when the widget is added again", () => {
    const removed = removeIssueLayoutField(BASIC_ISSUE_LAYOUT, "comments");
    const back = issueLayoutSchema.parse({
      ...removed,
      fields: [...removed.fields, { field: "comments", region: "main" }],
    });
    expect(back.fields.some(({ field }) => field === "comments")).toBe(true);
    expect(back.noDiscussion).toBeUndefined();
  });

  it("can never take the title", () => {
    expect(removeIssueLayoutField(BASIC_ISSUE_LAYOUT, "title")).toBe(
      BASIC_ISSUE_LAYOUT,
    );
  });
});

describe("a property group on the phone", () => {
  const group = {
    orientation: "horizontal" as const,
    fold: "closed" as const,
    pin: true as const,
  };
  const layout = {
    ...BASIC_ISSUE_LAYOUT,
    fields: BASIC_ISSUE_LAYOUT.fields.map((entry) =>
      entry.field === "status" ? { ...entry, group: "g1" } : entry,
    ),
    propertyGroups: { g1: group },
  };

  it("keeps whether it folds and whether it is pinned", () => {
    const parsed = issueLayoutSchema.parse(JSON.parse(JSON.stringify(layout)));
    expect(parsed.propertyGroups?.g1.fold).toBe("closed");
    expect(parsed.propertyGroups?.g1.pin).toBe(true);
  });

  it("drops what it doesn't know and tells the settings apart", () => {
    const odd = issueLayoutSchema.parse({
      ...layout,
      propertyGroups: { g1: { ...group, fold: "sideways", pin: false } },
    });
    expect(odd.propertyGroups?.g1.fold).toBeUndefined();
    expect(odd.propertyGroups?.g1.pin).toBeUndefined();
    expect(
      sameIssueLayout(layout, {
        ...layout,
        propertyGroups: { g1: { ...group, fold: "open" } },
      }),
    ).toBe(false);
  });
});

// BARY-240: the pinned bar showed only type, status, priority and assignee,
// in their own order, and only the first pinned group.
describe("issuePinnedFields", () => {
  const entry = (field: string, group?: string) =>
    ({
      field,
      region: "main",
      ...(group && { group }),
    }) as IssueLayoutFieldEntry;
  const fields = [
    entry("title"),
    entry("labels", "a"),
    entry("status", "a"),
    entry("description", "a"),
    entry("dueDate", "b"),
    entry("priority", "c"),
    entry("cf:customer", "b"),
    entry("created", "a"),
  ];
  const layout = {
    propertyGroups: {
      a: { orientation: "vertical", pin: true },
      b: { orientation: "vertical", pin: true },
      c: { orientation: "vertical" },
    },
  } as Parameters<typeof issuePinnedFields>[0];

  it("takes every property of every pinned group, in the layout's order", () => {
    expect(issuePinnedFields(layout, fields)).toEqual({
      target: "a",
      fields: ["labels", "status", "dueDate", "cf:customer", "created"],
    });
  });

  it("leaves out what doesn't show", () => {
    expect(
      issuePinnedFields(layout, fields, (e) => e.field !== "labels")?.fields,
    ).toEqual(["status", "dueDate", "cf:customer", "created"]);
  });

  it("starts with the first pinned group that has something to show", () => {
    expect(issuePinnedFields(layout, fields, (e) => e.group !== "a")).toEqual({
      target: "b",
      fields: ["dueDate", "cf:customer"],
    });
  });

  it("is nothing without a pinned group", () => {
    expect(issuePinnedFields({}, fields)).toBeUndefined();
  });
});

describe("widgets added as often as you like", () => {
  it("numbers a second insight and reads it back as the same kind", () => {
    let layout = BASIC_ISSUE_LAYOUT;
    expect(nextIssueCustomField(layout, "blockers")).toBe("blockers");
    layout = addIssueWidget(layout, "blockers");
    expect(nextIssueCustomField(layout, "blockers")).toBe("blockers-2");
    layout = addIssueWidget(layout, "blockers-2");
    expect(nextIssueCustomField(layout, "blockers")).toBe("blockers-3");
    expect(issueAddedKind("blockers-2")).toBe("blockers");
    expect(isIssueAddedField("blockers-2")).toBe(true);
    // The first has no number: `blockers-1` is nothing.
    expect(isIssueAddedField("blockers-1")).toBe(false);
  });

  it("keeps such a layout through the schema", () => {
    const layout = addIssueWidget(
      addIssueWidget(BASIC_ISSUE_LAYOUT, "blockers"),
      "blockers-2",
    );
    const parsed = issueLayoutSchema.parse(JSON.parse(JSON.stringify(layout)));
    expect(parsed.fields.map(({ field }) => field)).toEqual(
      expect.arrayContaining(["blockers", "blockers-2"]),
    );
  });

  it("takes up to 99 of a kind", () => {
    let layout = BASIC_ISSUE_LAYOUT;
    for (let index = 0; index < 99; index += 1) {
      const field = nextIssueCustomField(layout, "notice");
      if (!field) throw new Error(`stopped at ${index}`);
      layout = addIssueWidget(layout, field);
    }
    expect(nextIssueCustomField(layout, "notice")).toBeUndefined();
  });
});

describe("the issue's own fields, taken again", () => {
  it("names the field a numbered one stands for", () => {
    expect(issueBaseField("description-2")).toBe("description");
    expect(issueBaseField("status-17")).toBe("status");
    expect(issueBaseField("description")).toBe("description");
    // Not a second title, and `-1` is the field itself.
    expect(issueBaseField("title-2") as string).toBe("title-2");
    expect(issueBaseField("description-1") as string).toBe("description-1");
  });

  it("treats it like the field: kind, message and visibility", () => {
    expect(issueLayoutFieldKind("status-2")).toBe("property");
    expect(issueLayoutFieldKind("description-2")).toBe("content");
    expect(issueLayoutFieldMessage("description-2")).toBe(
      issueLayoutFieldMessage("description"),
    );
    expect(isIssueLayoutFieldVisible("estimateHours-2", new Set())).toBe(false);
    expect(
      isIssueLayoutFieldVisible("estimateHours-2", new Set(["estimateHours"])),
    ).toBe(true);
  });

  it("numbers the next one and keeps it through the schema", () => {
    let layout = BASIC_ISSUE_LAYOUT;
    expect(nextIssueCustomField(layout, "description")).toBe("description-2");
    layout = addIssueWidget(layout, "description-2");
    expect(nextIssueCustomField(layout, "description")).toBe("description-3");
    const parsed = issueLayoutSchema.parse(JSON.parse(JSON.stringify(layout)));
    expect(parsed.fields.map(({ field }) => field)).toContain("description-2");
  });
});

describe("tab groups in the sidebar", () => {
  const base: IssueLayout = {
    fields: [
      { field: "title", region: "main" },
      { field: "description", region: "main" },
      { field: "attachments", region: "sidebar" },
      { field: "relations", region: "sidebar" },
      { field: "status", region: "sidebar" },
    ],
  };

  it("bundles content held over content in the sidebar into a tab group there", () => {
    const grouped = groupIssueLayoutFields(base, "relations", "attachments");
    const [group] = issueLayoutTabGroups(grouped).filter(
      ({ id }) => id !== "discussion",
    );
    expect(group.tabs).toHaveLength(2);
    expect(issueTabGroupColumn(grouped, group.id)).toBe("sidebar");
    // The column survives a save and load.
    expect(issueLayoutSchema.parse(grouped).tabLooks).toEqual(grouped.tabLooks);
    // Taken apart, its widgets stay in the sidebar.
    expect(
      regionOf(dissolveIssueTabGroup(grouped, group.id as never), "sidebar"),
    ).toEqual(["attachments", "relations", "status"]);
  });

  it("moves a tab group between the columns", () => {
    const grouped = groupIssueLayoutFields(base, "relations", "attachments");
    const [group] = issueLayoutTabGroups(grouped).filter(
      ({ id }) => id !== "discussion",
    );
    const id = group.id as Parameters<typeof moveIssueTabGroup>[1];
    const inMain = moveIssueTabGroup(grouped, id, "description", "main");
    expect(issueTabGroupColumn(inMain, id)).toBe("main");
    expect(inMain.tabLooks).toBeUndefined();
    const back = moveIssueTabGroup(inMain, id, "status", "sidebar");
    expect(issueTabGroupColumn(back, id)).toBe("sidebar");
    expect(back.fields.at(-1)?.field).toBe("status");
  });
});

describe("copies for a new group or tab", () => {
  it("gives what is on the page a version of its own and keeps what was removed", () => {
    const base: IssueLayout = {
      fields: [
        { field: "title", region: "main" },
        { field: "status", region: "sidebar", group: "g1", accent: "teal" },
        { field: "type", region: "sidebar", group: "g1" },
      ],
      propertyGroups: { g1: { orientation: "vertical" } },
    };
    const { layout, fields } = copyIssueLayoutFields(base, [
      "status",
      "priority",
    ]);
    expect(fields).toEqual(["status-2", "priority"]);
    // In the standard look: the original's colours stay with it.
    expect(layout.fields.at(-1)).toEqual({ field: "status-2", region: "main" });
    // A new group of them leaves the first group as it was.
    const next = createIssuePropertyGroup(layout, fields);
    expect(
      next.fields.filter((e) => e.group === "g1").map((e) => e.field),
    ).toEqual(["status", "type"]);
  });
});

it("a new version of an own content keeps what it holds", () => {
  const base: IssueLayout = {
    fields: [
      { field: "title", region: "main" },
      {
        field: "notice-1",
        region: "main",
        accent: "red",
        config: { text: "Hallo" },
      },
    ],
  };
  const { layout, fields } = copyIssueLayoutFields(base, ["notice-1"]);
  expect(fields).toEqual(["notice-2"]);
  expect(layout.fields.at(-1)).toEqual({
    field: "notice-2",
    region: "main",
    config: { text: "Hallo" },
  });
});

describe("the default layout", () => {
  it.each([
    ["wide", DEFAULT_ISSUE_LAYOUT],
    ["compact", DEFAULT_COMPACT_ISSUE_LAYOUT],
  ])("is a valid %s layout and reads back unchanged", (_variant, layout) => {
    const parsed = issueLayoutSchema.parse(layout);
    expect(sameIssueLayout(parsed, layout)).toBe(true);
  });

  it.each([
    ["wide", DEFAULT_ISSUE_LAYOUT],
    ["compact", DEFAULT_COMPACT_ISSUE_LAYOUT],
  ])("holds every field of the issue (%s)", (_variant, layout) => {
    const placed = new Set(layout.fields.map(({ field }) => field));
    for (const field of DEFAULT_ISSUE_FIELDS)
      expect(placed.has(field)).toBe(true);
    for (const field of ISSUE_LAYOUT_FIELDS)
      expect(placed.has(field)).toBe(true);
  });

  it("restores a field taken out of it to its place", () => {
    const missing = {
      ...DEFAULT_ISSUE_LAYOUT,
      fields: DEFAULT_ISSUE_LAYOUT.fields.filter(
        ({ field }) => field !== "description",
      ),
    };
    const restored = restoreIssueLayoutField(missing, "description");
    expect(restored.fields.map(({ field }) => field)).toEqual(
      DEFAULT_ISSUE_LAYOUT.fields.map(({ field }) => field),
    );
  });
});
