import { expect, it } from "bun:test";
import {
  DEFAULT_ISSUE_LAYOUT,
  isIssueLayoutFieldVisible,
  isProtectedIssueLayoutField,
  issueLayoutSchema,
  issueLayoutTabs,
  moveIssueLayoutField,
  moveIssueLayoutTab,
  moveIssueTabFields,
  restoreIssueLayoutField,
  sameIssueLayout,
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
