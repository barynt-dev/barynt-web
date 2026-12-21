import { describe, expect, it } from "bun:test";
import {
  canMoveBetweenGroups,
  groupDefs,
  groupIdOf,
  groupPatch,
  visibleGroups,
} from "@/features/issues/views/group";
import type { Issue } from "@/types";

const labels = {
  unassigned: "Unassigned",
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

// BARY-283: a project's board shows only the values it offers; one it
// hides or another project's own shows up only while issues use it.
describe("grouping by values a project doesn't offer", () => {
  const status = (
    id: string,
    projectId: string | null,
    hiddenIn: string[] = [],
  ) => ({
    id,
    key: id,
    name: id,
    color: "#888888",
    category: "started",
    isColumn: true,
    projectId,
    hiddenIn,
  });
  const statuses = [
    status("todo", null),
    status("hidden", null, ["p1"]),
    status("review", "p1"),
    status("qa", "p2"),
  ];

  it("marks them unoffered and shows them only with issues", () => {
    const defs = groupDefs(
      "status",
      {
        statuses,
        priorities: [],
        issueTypes: [],
        members: [],
        projects,
        projectId: "p1",
      } as unknown as Parameters<typeof groupDefs>[1],
      labels,
      [],
    );
    expect(defs.filter((d) => d.unoffered).map((d) => d.id)).toEqual([
      "hidden",
      "qa",
    ]);
    const used = [
      { id: "a", project: "p1", status: "hidden" } as unknown as Issue,
    ];
    expect(visibleGroups(defs, used).map((d) => d.id)).toEqual([
      "todo",
      "hidden",
      "review",
    ]);
  });
});

describe("another project's own values across projects", () => {
  it("name their project", () => {
    const defs = groupDefs(
      "status",
      {
        statuses: [
          {
            id: "review",
            name: "Review",
            color: "#888888",
            category: "started",
            isColumn: true,
            projectId: "p1",
            hiddenIn: [],
          },
          {
            id: "todo",
            name: "Todo",
            color: "#888888",
            category: "unstarted",
            isColumn: true,
            projectId: null,
            hiddenIn: [],
          },
        ],
        priorities: [],
        issueTypes: [],
        members: [],
        projects,
      } as unknown as Parameters<typeof groupDefs>[1],
      labels,
      [],
    );
    expect(defs.map((d) => d.label)).toEqual(["Review · Mobile", "Todo"]);
  });
});
