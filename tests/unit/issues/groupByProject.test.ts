import { describe, expect, it } from "bun:test";
import {
  canMoveBetweenGroups,
  canMoveInto,
  groupDefs,
  groupIdOf,
  groupPatch,
  visibleGroups,
} from "@/features/issues/views/group";
import type { Issue } from "@/types";

const labels = {
  unassigned: "Unassigned",
  formerMember: "Former member",
  noStoryPoints: "No points",
  noValue: "No value",
};
const projects = [
  { id: "p1", name: "Mobile", color: "#5ab98a" },
  { id: "p2", name: "Web", color: "#3b7bd5" },
];
const issue = (id: string, project: string) =>
  ({ id, project }) as unknown as Issue;

describe("grouping by project (V8)", () => {
  it("groups by the issue's project, only projects that have issues", () => {
    const issues = [issue("a", "p2")];
    const defs = groupDefs(
      "project",
      { statuses: [], priorities: [], issueTypes: [], members: [], projects },
      labels,
      issues,
    );
    expect(defs.map((d) => [d.id, d.label, d.color])).toEqual([
      ["p1", "Mobile", "#5ab98a"],
      ["p2", "Web", "#3b7bd5"],
    ]);
    expect(visibleGroups(defs, issues).map((d) => d.id)).toEqual(["p2"]);
    expect(groupIdOf(issues[0], "project")).toBe("p2");
  });

  it("doesn't move a card into another project", () => {
    expect(canMoveBetweenGroups("project")).toBe(false);
    expect(canMoveBetweenGroups("status")).toBe(true);
    expect(groupPatch("project", "p1")).toEqual({});
  });
});

describe("grouping by assignee (BARY-323)", () => {
  const member = { id: "u1", firstName: "Ada", lastName: "Lovelace" };
  const assigned = (id: string, assignee: string | null) =>
    ({ id, assignee }) as unknown as Issue;

  it("keeps the issues of someone no longer a member in a group", () => {
    const issues = [
      assigned("a", "u1"),
      assigned("b", "gone"),
      assigned("c", null),
    ];
    const defs = groupDefs(
      "assignee",
      {
        statuses: [],
        priorities: [],
        issueTypes: [],
        members: [member as never],
      },
      labels,
      issues,
    );
    expect(visibleGroups(defs, issues).map((d) => [d.id, d.label])).toEqual([
      ["u1", "Ada Lovelace"],
      ["gone", "Former member"],
      ["none", "Unassigned"],
    ]);
    expect(defs.find((d) => d.id === "gone")?.former).toBe(true);
    expect(defs.find((d) => d.id === "u1")?.former).toBeUndefined();
  });

  it("numbers several former members' groups so they can be told apart", () => {
    const issues = [assigned("a", "gone1"), assigned("b", "gone2")];
    const defs = groupDefs(
      "assignee",
      {
        statuses: [],
        priorities: [],
        issueTypes: [],
        members: [member as never],
      },
      labels,
      issues,
    );
    expect(visibleGroups(defs, issues).map((d) => [d.id, d.label])).toEqual([
      ["gone1", "Former member 1"],
      ["gone2", "Former member 2"],
      ["none", "Unassigned"],
    ]);
  });
});

describe("canMoveInto (BARY-323)", () => {
  const members = [{ id: "u1" }];

  it("refuses a former member's group, nothing else", () => {
    expect(canMoveInto("assignee", "gone", members)).toBe(false);
    expect(canMoveInto("assignee", "u1", members)).toBe(true);
    expect(canMoveInto("assignee", "none", members)).toBe(true);
    expect(canMoveInto("status", "gone", members)).toBe(true);
  });
});
