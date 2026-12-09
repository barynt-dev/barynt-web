import { describe, expect, it } from "bun:test";
import {
  addIssuePropertyToGroup,
  canJoinIssuePropertyGroup,
  copyIssueLayoutFields,
  DEFAULT_COMPACT_ISSUE_LAYOUT,
  DEFAULT_ISSUE_LAYOUT,
  type IssueLayout,
  type IssueLayoutField,
  type IssueLayoutTab,
  isIssueLayoutFieldVisible,
  issueLayoutFieldKind,
  issueLayoutSchema,
  issueLayoutTabField,
  issueLayoutTabNumber,
  issuePropertyGroupMembers,
  nextIssueLayoutTab,
  removeIssueLayoutField,
  restoreIssueLayoutField,
  withIssueCustomFields,
} from "@/features/issues/widgets/model/issue-layout";
import {
  isIssueCustomFieldWidget,
  isIssueSingleValueField,
} from "@/features/issues/widgets/model/issue-widgets";

const groupOf = (layout: IssueLayout, field: string) =>
  layout.fields.find((entry) => entry.field === field)?.group;

const customGroup = (layout: IssueLayout) =>
  Object.entries(layout.propertyGroups ?? {}).find(
    ([, group]) => group.titleKey === "customFields",
  );

describe("custom fields as widgets", () => {
  it("are properties named after the field", () => {
    expect(isIssueCustomFieldWidget("cf:cf_1a2b")).toBe(true);
    expect(isIssueCustomFieldWidget("cf:")).toBe(false);
    expect(isIssueCustomFieldWidget("cf:a b")).toBe(false);
    expect(issueLayoutFieldKind("cf:cf_1")).toBe("property");
    expect(canJoinIssuePropertyGroup("cf:cf_1")).toBe(true);
    expect(isIssueSingleValueField("cf:cf_1")).toBe(true);
  });

  it("show only where the project has them", () => {
    expect(isIssueLayoutFieldVisible("cf:cf_1", new Set(["cf:cf_1"]))).toBe(
      true,
    );
    expect(isIssueLayoutFieldVisible("cf:cf_2", new Set(["cf:cf_1"]))).toBe(
      false,
    );
  });

  it("are never copied: there is one of each", () => {
    const layout = withIssueCustomFields(DEFAULT_ISSUE_LAYOUT, ["cf_1"]);
    expect(copyIssueLayoutFields(layout, ["cf:cf_1"]).fields).toEqual([
      "cf:cf_1",
    ]);
  });

  it("can have a tab of their own despite their colon", () => {
    const layout = withIssueCustomFields(DEFAULT_ISSUE_LAYOUT, ["cf_1"]);
    const tab = nextIssueLayoutTab(layout, "cf:cf_1");
    expect(tab).toBe("tab:cf:cf_1");
    expect(issueLayoutTabField(tab)).toBe("cf:cf_1");
    expect(issueLayoutTabNumber(tab)).toBeUndefined();
    const second = "tab:cf:cf_1:2" as IssueLayoutTab;
    expect(issueLayoutTabField(second)).toBe("cf:cf_1");
    expect(issueLayoutTabNumber(second)).toBe("2");
    expect(issueLayoutTabNumber("tab:description:3")).toBe("3");
  });
});

describe("withIssueCustomFields", () => {
  it("puts new fields into a card group of their own after planning", () => {
    const layout = withIssueCustomFields(DEFAULT_ISSUE_LAYOUT, [
      "cf_1",
      "cf_2",
    ]);
    const [id, group] = customGroup(layout) ?? [];
    expect(id).toBeDefined();
    expect(group?.icon).toBe("lucide:text-cursor-input");
    expect(issuePropertyGroupMembers(layout, id as string)).toMatchObject([
      { field: "cf:cf_1", region: "sidebar" },
      { field: "cf:cf_2", region: "sidebar" },
    ]);
    // Right behind the planning group, in its look.
    const planning = Object.entries(layout.propertyGroups ?? {}).find(
      ([, each]) => each.titleKey === "planning",
    );
    const lastPlanning = issuePropertyGroupMembers(
      layout,
      planning?.[0] as string,
    ).at(-1);
    const fields = layout.fields.map(({ field }) => field);
    expect(fields.indexOf("cf:cf_1")).toBe(
      fields.indexOf(lastPlanning?.field as IssueLayoutField) + 1,
    );
    // A card of its own, not in the planning group's colours.
    expect(group).toEqual({
      orientation: "vertical",
      view: "card",
      titleKey: "customFields",
      icon: "lucide:text-cursor-input",
    });
  });

  it("does the same in the compact layout", () => {
    const layout = withIssueCustomFields(DEFAULT_COMPACT_ISSUE_LAYOUT, [
      "cf_1",
    ]);
    expect(customGroup(layout)).toBeDefined();
    expect(groupOf(layout, "cf:cf_1")).toBe(customGroup(layout)?.[0]);
  });

  it("adds a later field to the existing group", () => {
    const first = withIssueCustomFields(DEFAULT_ISSUE_LAYOUT, ["cf_1"]);
    const next = withIssueCustomFields(first, ["cf_1", "cf_2"]);
    const id = customGroup(first)?.[0] as string;
    expect(
      issuePropertyGroupMembers(next, id).map(({ field }) => field),
    ).toEqual(["cf:cf_1", "cf:cf_2"]);
    expect(Object.keys(next.propertyGroups ?? {})).toEqual(
      Object.keys(first.propertyGroups ?? {}),
    );
  });

  it("leaves a field where it was moved to", () => {
    const first = withIssueCustomFields(DEFAULT_ISSUE_LAYOUT, ["cf_1"]);
    const moved: IssueLayout = {
      ...first,
      fields: first.fields.map((entry) =>
        entry.field === "cf:cf_1"
          ? { field: "cf:cf_1", region: "main" }
          : entry,
      ),
    };
    expect(withIssueCustomFields(moved, ["cf_1"])).toBe(moved);
  });

  it("is a no-op when nothing is new", () => {
    const first = withIssueCustomFields(DEFAULT_ISSUE_LAYOUT, ["cf_1"]);
    expect(withIssueCustomFields(first, ["cf_1"])).toBe(first);
    expect(withIssueCustomFields(DEFAULT_ISSUE_LAYOUT, [])).toBe(
      DEFAULT_ISSUE_LAYOUT,
    );
  });

  it("drops fields that no longer exist, and their empty group", () => {
    const first = withIssueCustomFields(DEFAULT_ISSUE_LAYOUT, ["cf_1"]);
    const gone = withIssueCustomFields(first, []);
    expect(gone.fields.some(({ field }) => field === "cf:cf_1")).toBe(false);
    expect(customGroup(gone)).toBeUndefined();
  });

  it("keeps a removed field off, also through saving", () => {
    const first = withIssueCustomFields(DEFAULT_ISSUE_LAYOUT, ["cf_1", "cf_2"]);
    const removed = removeIssueLayoutField(first, "cf:cf_1");
    expect(removed.noCustomFields).toEqual(["cf:cf_1"]);
    const stored = issueLayoutSchema.parse(JSON.parse(JSON.stringify(removed)));
    expect(stored.noCustomFields).toEqual(["cf:cf_1"]);
    const loaded = withIssueCustomFields(stored, ["cf_1", "cf_2"]);
    expect(loaded.fields.some(({ field }) => field === "cf:cf_1")).toBe(false);
    expect(groupOf(loaded, "cf:cf_2")).toBeDefined();
  });

  it("forgets a removed field once it is back", () => {
    const first = withIssueCustomFields(DEFAULT_ISSUE_LAYOUT, ["cf_1"]);
    const removed = removeIssueLayoutField(first, "cf:cf_1");
    const back = restoreIssueLayoutField(removed, "cf:cf_1");
    expect(groupOf(back, "cf:cf_1")).toBeDefined();
    const stored = issueLayoutSchema.parse(JSON.parse(JSON.stringify(back)));
    expect(stored.noCustomFields).toBeUndefined();
  });

  it("forgets a removed field that no longer exists", () => {
    const first = withIssueCustomFields(DEFAULT_ISSUE_LAYOUT, ["cf_1"]);
    const removed = removeIssueLayoutField(first, "cf:cf_1");
    expect(withIssueCustomFields(removed, []).noCustomFields).toBeUndefined();
  });

  it("brings a field without a place into its group", () => {
    const back = restoreIssueLayoutField(DEFAULT_ISSUE_LAYOUT, "cf:cf_9");
    expect(groupOf(back, "cf:cf_9")).toBe(customGroup(back)?.[0]);
  });

  it("moves a field into another group instead of copying it", () => {
    const first = withIssueCustomFields(DEFAULT_ISSUE_LAYOUT, ["cf_1"]);
    const planning = Object.entries(first.propertyGroups ?? {}).find(
      ([, each]) => each.titleKey === "planning",
    )?.[0] as string;
    const moved = addIssuePropertyToGroup(first, "cf:cf_1", planning);
    expect(groupOf(moved, "cf:cf_1")).toBe(planning);
    expect(
      moved.fields.filter(({ field }) => field.startsWith("cf:")),
    ).toHaveLength(1);
    // Its own group had only it: gone.
    expect(customGroup(moved)).toBeUndefined();
  });
});

describe("the one custom fields widget of before", () => {
  it("is dropped from a stored layout instead of breaking it", () => {
    const parsed = issueLayoutSchema.safeParse({
      fields: [
        { field: "title", region: "main" },
        { field: "customFields", region: "sidebar" },
      ],
    });
    expect(parsed.success).toBe(true);
    expect(
      parsed.data?.fields.some(({ field }) => String(field) === "customFields"),
    ).toBe(false);
  });

  it("stores a custom field's widget with its look", () => {
    const parsed = issueLayoutSchema.parse({
      fields: [{ field: "cf:cf_1", region: "sidebar", accent: "blue" }],
    });
    expect(parsed.fields).toContainEqual({
      field: "cf:cf_1",
      region: "sidebar",
      accent: "blue",
    });
  });
});
