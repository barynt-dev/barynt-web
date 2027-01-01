import { describe, expect, it } from "bun:test";
import {
  attentionParams,
  staleSince,
} from "@/features/dashboard/widgets/tiles/data/attention-params";
import { parseFilterParams } from "@/features/issues/filters/filter-url";

const priorities = [
  { id: 0, key: "none" },
  { id: 1, key: "low" },
  { id: 2, key: "medium" },
  { id: 3, key: "high" },
  { id: 4, key: "urgent" },
];

describe("the attention widget's full list (BARY-345)", () => {
  it("counts stale from midnight, as the board's updated.before does", () => {
    const since = staleSince(14, new Date(2027, 0, 20, 15, 30));
    expect(since).toEqual(new Date(2027, 0, 6));
  });

  it("is open AND (overdue OR high and up OR in work and stale)", () => {
    const params = attentionParams(priorities, new Date(2027, 0, 6));
    expect(params).toEqual([
      ["statusCategory.not", "completed,canceled"],
      [
        "or",
        "dueDate.within:overdue;priority.gte:high;statusCategory:started~updated.before:2027-01-06",
      ],
    ]);
    // …and the board reads it back as that tree.
    const tree = parseFilterParams(new URLSearchParams(params));
    expect(tree).toEqual({
      op: "and",
      rules: [
        {
          field: "statusCategory",
          is: "none",
          value: ["completed", "canceled"],
        },
        {
          op: "or",
          rules: [
            { field: "dueDate", is: "within", value: "overdue" },
            { field: "priority", is: "gte", value: "high" },
            {
              op: "and",
              rules: [
                { field: "statusCategory", is: "any", value: ["started"] },
                { field: "updated", is: "before", value: "2027-01-06" },
              ],
            },
          ],
        },
      ],
    });
  });

  it("leaves the priority out where nothing reaches 3", () => {
    const [, [, or]] = attentionParams(
      [{ id: 1, key: "low" }],
      new Date(2027, 0, 6),
    );
    expect(or).not.toContain("priority");
  });
});

describe("repeated keys in a page's searchParams (BARY-345)", () => {
  it("reads an array as AND-ed values instead of throwing", () => {
    const fromArray = parseFilterParams({
      or: [
        "status:todo;status:doing",
        "priority.gte:high;dueDate.within:overdue",
      ],
      assignee: ["@me", "ann"],
    });
    const fromSearch = parseFilterParams(
      new URLSearchParams([
        ["or", "status:todo;status:doing"],
        ["or", "priority.gte:high;dueDate.within:overdue"],
        ["assignee", "@me"],
        ["assignee", "ann"],
      ]),
    );
    expect(fromArray).toEqual(fromSearch);
    expect(fromArray.rules).toHaveLength(4);
  });

  it("reads one `or` with `|` segments like two `or` keys", () => {
    const joined = parseFilterParams({
      or: "status:todo;status:doing|priority.gte:high;dueDate.within:overdue",
    });
    const repeated = parseFilterParams({
      or: [
        "status:todo;status:doing",
        "priority.gte:high;dueDate.within:overdue",
      ],
    });
    expect(joined).toEqual(repeated);
  });
});
