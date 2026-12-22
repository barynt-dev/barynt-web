import { describe, expect, it } from "bun:test";
import {
  arrivalAutomations,
  checkMove,
  cleanConfig,
  missingFields,
  pathAllowed,
  rulesIn,
  templateRules,
  type WorkflowRuleLite,
} from "@/lib/workflow-rules";

// The workflow rules' evaluator (BARY-285): the same code decides on the
// board, in the pickers, in the server actions and in the API.

const STATUSES = [
  { id: "backlog", category: "backlog" as const },
  { id: "todo", category: "unstarted" as const },
  { id: "in_progress", category: "started" as const },
  { id: "in_review", category: "started" as const },
  { id: "done", category: "completed" as const },
  { id: "canceled", category: "canceled" as const },
];

let n = 0;
const rule = (
  status: string,
  kind: WorkflowRuleLite["kind"],
  config: WorkflowRuleLite["config"] = {},
  projectId: string | null = null,
): WorkflowRuleLite => ({
  id: `r${++n}`,
  projectId,
  status,
  kind,
  config,
  template: null,
});

const issue = (status: string, extra = {}) => ({
  status,
  project: "p1",
  assignee: "u1",
  storyPoints: 3,
  estimateHours: 2,
  dueDate: 1,
  labels: ["l1"],
  ...extra,
});

describe("pathAllowed", () => {
  it("allows every move without rules", () => {
    expect(pathAllowed("done", "backlog", STATUSES, [])).toBe(true);
  });

  it("locks the targets of a block rule, only from its status", () => {
    const rules = [rule("in_review", "block", { targets: ["backlog"] })];
    expect(pathAllowed("in_review", "backlog", STATUSES, rules)).toBe(false);
    expect(pathAllowed("in_review", "todo", STATUSES, rules)).toBe(true);
    expect(pathAllowed("todo", "backlog", STATUSES, rules)).toBe(true);
  });

  it("forwardOnly goes by board order", () => {
    const rules = [rule("in_progress", "forwardOnly")];
    expect(pathAllowed("in_progress", "todo", STATUSES, rules)).toBe(false);
    expect(pathAllowed("in_progress", "in_review", STATUSES, rules)).toBe(true);
  });

  it("noBack only keeps out backlog and not-started statuses", () => {
    const rules = [rule("in_review", "noBack")];
    expect(pathAllowed("in_review", "backlog", STATUSES, rules)).toBe(false);
    expect(pathAllowed("in_review", "todo", STATUSES, rules)).toBe(false);
    expect(pathAllowed("in_review", "in_progress", STATUSES, rules)).toBe(true);
  });

  it("onlyFrom lets in only the listed sources", () => {
    const rules = [rule("done", "onlyFrom", { from: ["in_review"] })];
    expect(pathAllowed("todo", "done", STATUSES, rules)).toBe(false);
    expect(pathAllowed("in_review", "done", STATUSES, rules)).toBe(true);
  });

  it("anywhere wins over every other move rule", () => {
    const rules = [
      rule("in_review", "block", { targets: ["canceled"] }),
      rule("canceled", "onlyFrom", { from: ["todo"] }),
      rule("canceled", "anywhere"),
    ];
    expect(pathAllowed("in_review", "canceled", STATUSES, rules)).toBe(true);
  });

  it("a project's anywhere lifts only the project's own move rules", () => {
    const workspace = rule("done", "onlyFrom", { from: ["in_review"] });
    const project = [
      rule("done", "anywhere", {}, "p1"),
      rule("in_progress", "block", { targets: ["done"] }, "p1"),
    ];
    // The workspace's approval path still holds…
    expect(
      pathAllowed("in_progress", "done", STATUSES, [workspace, ...project]),
    ).toBe(false);
    // …while the project's own block is lifted.
    expect(pathAllowed("in_progress", "done", STATUSES, project)).toBe(true);
  });
});

describe("checkMove", () => {
  it("staying in the same status always passes", () => {
    const rules = [rule("todo", "roles", { roles: ["project_admin"] })];
    expect(
      checkMove(issue("todo"), "todo", STATUSES, rules, { role: null }),
    ).toEqual({ ok: true });
  });

  it("refuses a role that isn't listed, unless they manage the workflow", () => {
    const rules = [rule("done", "roles", { roles: ["project_admin"] })];
    expect(
      checkMove(issue("in_review"), "done", STATUSES, rules, {
        role: "contributor",
      }),
    ).toEqual({ ok: false, reason: "role", roles: ["project_admin"] });
    expect(
      checkMove(issue("in_review"), "done", STATUSES, rules, {
        role: "project_admin",
      }).ok,
    ).toBe(true);
    expect(
      checkMove(issue("in_review"), "done", STATUSES, rules, {
        role: "contributor",
        manage: true,
      }).ok,
    ).toBe(true);
  });

  it("waits for open sub-issues; an unknown count passes (the server knows)", () => {
    const rules = [rule("done", "subIssuesDone")];
    expect(
      checkMove(
        issue("in_review", { openSubIssues: 2 }),
        "done",
        STATUSES,
        rules,
        { role: null },
      ),
    ).toEqual({ ok: false, reason: "subIssues" });
    expect(
      checkMove(issue("in_review"), "done", STATUSES, rules, { role: null }).ok,
    ).toBe(true);
  });

  it("names the missing fields of every fields rule, last", () => {
    const rules = [
      rule("in_progress", "fields", { fields: ["assignee"] }),
      rule("in_progress", "fields", { fields: ["storyPoints"] }),
    ];
    expect(
      checkMove(
        issue("todo", { assignee: null, storyPoints: null }),
        "in_progress",
        STATUSES,
        rules,
        { role: null },
      ),
    ).toEqual({
      ok: false,
      reason: "fields",
      missing: ["assignee", "storyPoints"],
    });
  });

  it("a locked path comes before missing fields", () => {
    const rules = [
      rule("done", "onlyFrom", { from: ["in_review"] }),
      rule("done", "fields", { fields: ["assignee"] }),
    ];
    expect(
      checkMove(issue("todo", { assignee: null }), "done", STATUSES, rules, {
        role: null,
      }),
    ).toEqual({ ok: false, reason: "blocked" });
  });

  it("applies the workspace's rules and the issue's project's, not others'", () => {
    const rules = [
      rule("done", "onlyFrom", { from: ["in_review"] }, "p2"),
      rule("done", "roles", { roles: ["project_admin"] }, "p1"),
    ];
    expect(rulesIn(rules, "p1").map((r) => r.projectId)).toEqual(["p1"]);
    const result = checkMove(issue("todo"), "done", STATUSES, rules, {
      role: "contributor",
    });
    expect(result).toMatchObject({ ok: false, reason: "role" });
  });
});

describe("missingFields", () => {
  it("treats unknown (undefined) values as set", () => {
    expect(
      missingFields({ status: "todo", project: "p1" }, [
        "assignee",
        "labels",
        "dueDate",
      ]),
    ).toEqual([]);
    expect(
      missingFields({ status: "todo", project: "p1", labels: [] }, ["labels"]),
    ).toEqual(["labels"]);
  });
});

describe("cleanConfig", () => {
  it("keeps only what a kind reads, without junk or duplicates", () => {
    expect(
      cleanConfig("fields", { fields: ["assignee", "nope", "assignee", 3] }),
    ).toEqual({ fields: ["assignee"] });
    expect(
      cleanConfig("block", { targets: ["a", "a", ""], roles: ["x"] }),
    ).toEqual({ targets: ["a"] });
    expect(cleanConfig("noBack", { targets: ["a"] })).toEqual({});
    expect(cleanConfig("roles", null)).toEqual({ roles: [] });
  });
});

describe("arrivalAutomations", () => {
  it("lists the automations on the target status for the project", () => {
    const rules = [
      rule("in_progress", "assignMover"),
      rule("in_progress", "fields", { fields: ["assignee"] }),
      rule("in_progress", "parentFollows", {}, "p2"),
    ];
    expect(arrivalAutomations("in_progress", "p1", rules)).toEqual([
      "assignMover",
    ]);
  });
});

describe("templateRules", () => {
  it("free has no rules", () => {
    expect(templateRules("free", STATUSES)).toEqual([]);
  });

  it("review goes by category: Done only from the last started status", () => {
    const drafts = templateRules("review", STATUSES);
    expect(drafts).toContainEqual({
      status: "done",
      kind: "onlyFrom",
      config: { from: ["in_review"] },
    });
    expect(drafts).toContainEqual({
      status: "in_review",
      kind: "noBack",
      config: {},
    });
    expect(drafts).toContainEqual({
      status: "in_progress",
      kind: "fields",
      config: { fields: ["assignee"] },
    });
  });

  it("review skips the review rules with a single started status", () => {
    const drafts = templateRules(
      "review",
      STATUSES.filter((s) => s.id !== "in_review"),
    );
    expect(drafts.map((d) => d.kind)).toEqual(["fields"]);
  });

  it("stepwise keeps canceling open from anywhere", () => {
    expect(templateRules("stepwise", STATUSES)).toContainEqual({
      status: "canceled",
      kind: "anywhere",
      config: {},
    });
  });
});
