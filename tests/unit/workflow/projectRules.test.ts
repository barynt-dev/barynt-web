import { describe, expect, it } from "bun:test";
import {
  perProjectValues,
  perProjectWhere,
  projectRules,
} from "@/features/dashboard/widgets/tiles/data/project-rules";
import { DEFAULT_PRIORITIES, DEFAULT_STATUSES } from "@/lib/workspace-defaults";

// The dashboard decides "In review", "Urgent" and "Needs attention" per
// project (BARY-281): one project's own values must not change another's
// numbers.

const statuses = DEFAULT_STATUSES.map(({ id, category }) => ({
  id,
  category,
  projectId: null as string | null,
}));
const priorities = DEFAULT_PRIORITIES.map(({ id }) => ({
  id,
  urgent: id >= 4,
  projectId: null as string | null,
}));

// Project B adds a later `started` status and a higher non-urgent priority.
const withB = {
  statuses: [
    ...statuses,
    { id: "qa", category: "started" as const, projectId: "B" },
  ],
  priorities: [...priorities, { id: 5, urgent: false, projectId: "B" }],
};

function rulesFor(...ids: string[]) {
  return {
    rules: new Map(
      ids.map((id) => [id, projectRules(id, withB.statuses, withB.priorities)]),
    ),
  };
}

describe("projectRules", () => {
  it("keeps the defaults for a project without values of its own", () => {
    expect(projectRules("A", withB.statuses, withB.priorities)).toEqual({
      review: "in_review",
      attention: [4, 3],
      urgent: [4],
    });
  });

  it("uses a project's own values for that project only", () => {
    expect(projectRules("B", withB.statuses, withB.priorities)).toEqual({
      review: "qa",
      attention: [4, 5],
      urgent: [4],
    });
  });
});

describe("perProjectWhere", () => {
  it("joins one branch per distinct rule", () => {
    expect(perProjectWhere(rulesFor("A", "B"), "status", reviewOf)).toEqual({
      OR: [
        { projectId: { in: ["A"] }, status: { in: ["in_review"] } },
        { projectId: { in: ["B"] }, status: { in: ["qa"] } },
      ],
    });
  });

  it("gives project A the same answer with or without B", () => {
    const alone = perProjectWhere(
      rulesFor("A"),
      "priority",
      (r) => r.attention,
    );
    const both = perProjectWhere(
      rulesFor("A", "B"),
      "priority",
      (r) => r.attention,
    );
    expect(both.OR).toContainEqual(alone.OR?.[0]);
  });

  it("matches nothing when no project has a value", () => {
    const none = {
      rules: new Map([["A", { review: null, attention: [], urgent: [] }]]),
    };
    expect(perProjectWhere(none, "status", reviewOf)).toEqual({
      id: { in: [] },
    });
    expect(perProjectValues(none, reviewOf)).toEqual([]);
  });
});

function reviewOf(r: { review: string | null }) {
  return r.review ? [r.review] : [];
}
