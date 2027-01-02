import { describe, expect, it } from "bun:test";
import {
  relevantParam,
  relevantWhere,
} from "@/features/dashboard/widgets/tiles/data/attention-relevance";
import { parseWidgets } from "@/features/dashboard/widgets/tiles/model/schema";
import { parseFilterParams } from "@/features/issues/filters/filter-url";

const priorities = [
  { id: 0, key: "none" },
  { id: 1, key: "low" },
  { id: 2, key: "medium" },
  { id: 3, key: "high" },
  { id: 4, key: "urgent" },
];

describe("'Needs attention' for me (BARY-346)", () => {
  it("is mine, reported by me, or urgent and unassigned where I'm a member", () => {
    expect(relevantWhere("u1", ["p1", "p2"])).toEqual({
      OR: [
        { assigneeId: "u1" },
        { reporterId: "u1" },
        {
          assigneeId: null,
          priority: { gte: 4 },
          projectId: { in: ["p1", "p2"] },
        },
      ],
    });
  });

  it("leaves the unassigned branch out without a project of mine", () => {
    expect(relevantWhere("u1", [])).toEqual({
      OR: [{ assigneeId: "u1" }, { reporterId: "u1" }],
    });
  });

  it("says the same as a list filter", () => {
    const [key, value] = relevantParam(priorities, ["web", "app"]);
    expect(key).toBe("or");
    expect(parseFilterParams({ or: value })).toEqual({
      op: "and",
      rules: [
        {
          op: "or",
          rules: [
            { field: "assignee", is: "any", value: ["@me"] },
            { field: "reporter", is: "any", value: ["@me"] },
            {
              op: "and",
              rules: [
                { field: "priority", is: "gte", value: "urgent" },
                { field: "assignee", is: "empty" },
                { field: "project", is: "any", value: ["web", "app"] },
              ],
            },
          ],
        },
      ],
    });
  });

  it("names only me when I'm in no project", () => {
    expect(relevantParam(priorities, [])).toEqual([
      "or",
      "assignee:@me;reporter:@me",
    ]);
  });

  it("keeps the widget setting when a layout is read back", () => {
    const widgets = parseWidgets([
      { id: "a", type: "attention", size: "L", config: { audience: "all" } },
    ]);
    expect(widgets?.[0].config.audience).toBe("all");
    expect(
      parseWidgets([
        { id: "a", type: "attention", size: "L", config: { audience: "boss" } },
      ]),
    ).toBeNull();
  });
});
