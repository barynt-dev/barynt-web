import { describe, expect, it } from "bun:test";
import { issueWidgetEntries } from "@/features/issues/widgets/gallery/issueWidgetEntries";
import {
  DEFAULT_ISSUE_LAYOUT,
  issueLayoutSchema,
  issueProjectField,
  removeIssueLayoutField,
  restoreIssueLayoutField,
  sameIssueLayout,
  updateIssuePropertyGroup,
} from "@/features/issues/widgets/model/issue-layout";
import { visibleDetailFields } from "@/features/projects/detail-fields";

/** Echoes the key, so entries can be told apart without messages. */
const t = ((key: string) => key) as unknown as Parameters<
  typeof issueWidgetEntries
>[2];

describe("issueProjectField", () => {
  it("names the project field a widget shows", () => {
    expect(issueProjectField("priority")).toBe("priority");
    expect(issueProjectField("dueDate")).toBe("dueDate");
    // Sub-issues go with relations.
    expect(issueProjectField("subIssues")).toBe("relations");
    // A further copy is the same field.
    expect(issueProjectField("labels-2")).toBe("labels");
  });

  it("is unset for what a project can't switch off", () => {
    for (const field of ["status", "assignee", "type", "description"] as const)
      expect(issueProjectField(field)).toBeUndefined();
    expect(issueProjectField("title")).toBeUndefined();
    expect(issueProjectField("created")).toBeUndefined();
    expect(issueProjectField("divider-1")).toBeUndefined();
  });
});

describe("the gallery and switched-off fields", () => {
  const hidden = visibleDetailFields(["dueDate", "relations"]);
  const entries = issueWidgetEntries(DEFAULT_ISSUE_LAYOUT, hidden, t);

  it("offers a switched-off field greyed, to switch on", () => {
    const due = entries.find((entry) => entry.id === "dueDate");
    expect(due).toMatchObject({
      off: "dueDate",
      field: "dueDate",
      group: "properties",
    });
    const relations = entries.find((entry) => entry.id === "relations");
    expect(relations).toMatchObject({ off: "relations", group: "content" });
    expect(entries.find((entry) => entry.id === "subIssues")?.off).toBe(
      "relations",
    );
  });

  it("lists each field once, on or off", () => {
    const ids = entries.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("marks nothing as off while every field is on", () => {
    const all = issueWidgetEntries(
      DEFAULT_ISSUE_LAYOUT,
      visibleDetailFields([]),
      t,
    );
    expect(all.some((entry) => entry.off)).toBe(false);
  });

  it("puts a field switched back on where it belongs", () => {
    const without = removeIssueLayoutField(DEFAULT_ISSUE_LAYOUT, "dueDate");
    const back = restoreIssueLayoutField(without, "dueDate");
    const at = (layout: typeof DEFAULT_ISSUE_LAYOUT) =>
      layout.fields.find((entry) => entry.field === "dueDate");
    expect(at(without)).toBeUndefined();
    expect(at(back)?.region).toBe(at(DEFAULT_ISSUE_LAYOUT)?.region);
  });
});

describe("standard group names", () => {
  const withKey = (titleKey: unknown) =>
    issueLayoutSchema.parse({
      ...DEFAULT_ISSUE_LAYOUT,
      propertyGroups: {
        ...DEFAULT_ISSUE_LAYOUT.propertyGroups,
        g3: { ...DEFAULT_ISSUE_LAYOUT.propertyGroups?.g3, titleKey },
      },
    }).propertyGroups?.g3;

  it("keeps a known name to translate where it shows", () => {
    expect(DEFAULT_ISSUE_LAYOUT.propertyGroups?.g3?.titleKey).toBe("planning");
    expect(withKey("planning")?.titleKey).toBe("planning");
  });

  it("drops an unknown one without losing the group", () => {
    const group = withKey("whatever");
    expect(group).toBeDefined();
    expect(group?.titleKey).toBeUndefined();
  });
});

describe("a standard group name given up", () => {
  it("counts as a change, so the group can lose its name", () => {
    const next = updateIssuePropertyGroup(DEFAULT_ISSUE_LAYOUT, "g3", {
      title: "",
      titleKey: undefined,
    });
    expect(next).not.toBe(DEFAULT_ISSUE_LAYOUT);
    expect(next.propertyGroups?.g3?.titleKey).toBeUndefined();
    expect(sameIssueLayout(next, DEFAULT_ISSUE_LAYOUT)).toBe(false);
  });
});
