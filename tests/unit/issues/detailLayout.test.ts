import { expect, it } from "bun:test";
import {
  DEFAULT_ISSUE_DETAIL_ARRANGEMENT as defaults,
  issueDetailLayoutSchema,
  placeIssueField,
} from "@/features/issues/detail-layout";

it("restores the Details field in layouts saved before it was configurable", () => {
  const legacy = {
    ...defaults,
    fields: defaults.fields.filter(({ key }) => key !== "details"),
  };
  expect(issueDetailLayoutSchema.parse(legacy)).toEqual(defaults);
});

it("moves one field before another and preserves other placements", () => {
  const layout = placeIssueField(defaults, "status", "main", "attachments");
  expect(
    layout.fields.filter(({ area }) => area === "main").map(({ key }) => key),
  ).toEqual(["description", "relations", "status", "attachments"]);
  expect(layout.fields.filter(({ key }) => key === "status")).toHaveLength(1);
});

it("stores hidden fields and fields placed in the built-in tabs", () => {
  const hidden = placeIssueField(defaults, "details", "hidden");
  const layout = placeIssueField(hidden, "description", "activity");
  expect(issueDetailLayoutSchema.parse(layout)).toEqual(layout);
});

it("rejects drops into tabs that are absent from the layout", () => {
  const layout = placeIssueField(defaults, "description", "tab-absent");
  expect(issueDetailLayoutSchema.safeParse(layout).success).toBe(false);
});
