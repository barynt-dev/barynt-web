import { expect, it } from "bun:test";
import {
  DEFAULT_ISSUE_LAYOUT,
  issueLayoutSchema,
  moveIssueLayoutField,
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

it("validates empty layouts and rejects duplicate or protected fields", () => {
  expect(issueLayoutSchema.safeParse({ fields: [] }).success).toBe(true);
  expect(
    issueLayoutSchema.safeParse({
      fields: [
        { field: "status", region: "main" },
        { field: "status", region: "sidebar" },
      ],
    }).success,
  ).toBe(false);
  for (const field of ["title", "activity", "comments"]) {
    expect(
      issueLayoutSchema.safeParse({ fields: [{ field, region: "sidebar" }] })
        .success,
    ).toBe(false);
  }
});
