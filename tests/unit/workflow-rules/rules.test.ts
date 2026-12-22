import { beforeEach, describe, expect, it, mock } from "bun:test";

// The workflow rules on the server (BARY-285): editing them (who may, what
// they refuse, one rule per status and kind) and checking a status change
// against them. Runs in its own process: it mocks `@/lib/permissions`,
// `@/lib/audit` and the issue audit entirely.

const store = {
  workflowRule: {
    findMany: mock(async () => [] as unknown[]),
    findFirst: mock(async () => null as unknown),
    findUnique: mock(async () => null as unknown),
    create: mock(async () => ({})),
    createMany: mock(async () => ({})),
    update: mock(async () => ({})),
    delete: mock(async () => ({})),
    deleteMany: mock(async () => ({})),
  },
  status: { findMany: mock(async () => [] as unknown[]) },
  role: { findMany: mock(async () => [] as unknown[]) },
  project: { findUnique: mock(async () => null as unknown) },
  issue: {
    count: mock(async () => 0),
    findUnique: mock(async () => null as unknown),
    findMany: mock(async () => [] as unknown[]),
    update: mock(async () => ({})),
    updateMany: mock(async () => ({ count: 1 })),
  },
  $executeRaw: mock(async () => 0),
  $transaction: mock(async (fn: (t: unknown) => unknown) => fn(store)),
};

mock.module("@/lib/db", () => ({ db: store }));

class PermissionError extends Error {}
const access = {
  role: "contributor" as string | null,
  manage: false,
  /** issue.update.any, for the parent the automation moves. */
  edit: true,
};
mock.module("@/lib/permissions", () => ({
  requirePermission: mock(async () => "u1"),
  accessFor: mock(async () => ({
    roleKey: () => access.role,
    has: (p: string) => (p === "config.manage" ? access.manage : access.edit),
  })),
  PermissionError,
}));
mock.module("@/lib/audit", () => ({ recordAudit: mock(async () => {}) }));
mock.module("@/lib/realtime/store", () => ({ recordProjectChange: mock() }));
mock.module("next/cache", () => ({ revalidatePath: mock() }));
mock.module("@/features/issues/activity/audit", () => ({
  recordStatusChangeAudit: mock(async () => {}),
}));

import {
  addWorkflowRule,
  applyWorkflowTemplate,
  setTransitionLocked,
  updateWorkflowRule,
} from "@/features/workflow/rule-actions";
import {
  assertStatusMove,
  checkStatusMove,
  runArrivalAutomations,
  TransitionError,
} from "@/features/workflow/rules";
import { requirePermission } from "@/lib/permissions";

// biome-ignore lint/suspicious/noExplicitAny: mocks are loosely typed
const m = (fn: unknown) => fn as any;

const STATUSES = [
  { key: "backlog", category: "backlog" },
  { key: "todo", category: "unstarted" },
  { key: "in_progress", category: "started" },
  { key: "in_review", category: "started" },
  { key: "done", category: "completed" },
  { key: "canceled", category: "canceled" },
];

const row = (over: Record<string, unknown>) => ({
  id: "wr1",
  workspaceId: "w1",
  projectId: null,
  status: "done",
  kind: "onlyFrom",
  config: { from: ["in_review"] },
  template: null,
  createdAt: new Date(),
  ...over,
});

beforeEach(() => {
  for (const group of Object.values(store))
    if (typeof group === "object")
      for (const fn of Object.values(group)) m(fn).mockClear();
  m(store.status.findMany).mockImplementation(async () => STATUSES);
  m(store.role.findMany).mockImplementation(async () => [
    { key: "project_admin" },
    { key: "contributor" },
  ]);
  m(store.workflowRule.findMany).mockImplementation(async () => []);
  m(store.workflowRule.findFirst).mockImplementation(async () => null);
  access.role = "contributor";
  access.manage = false;
  access.edit = true;
});

describe("addWorkflowRule", () => {
  it("needs config.manage in the workspace", async () => {
    await addWorkflowRule("w1", null, "done", "subIssuesDone");
    expect(m(requirePermission).mock.calls[0]).toEqual([
      "config.manage",
      { workspaceId: "w1" },
    ]);
  });

  it("refuses an unknown kind or status", async () => {
    expect(await addWorkflowRule("w1", null, "done", "explode")).toEqual({
      error: "rule_invalid",
    });
    expect(await addWorkflowRule("w1", null, "nope", "noBack")).toEqual({
      error: "rule_invalid",
    });
    expect(store.workflowRule.create).not.toHaveBeenCalled();
  });

  it("refuses a kind that needs a choice without one that exists", async () => {
    expect(
      await addWorkflowRule("w1", null, "done", "roles", { roles: ["ghost"] }),
    ).toEqual({ error: "rule_invalid" });
    expect(
      await addWorkflowRule("w1", null, "done", "onlyFrom", { from: ["nope"] }),
    ).toEqual({ error: "rule_invalid" });
  });

  it("creates the rule with only known values", async () => {
    await addWorkflowRule("w1", null, "done", "roles", {
      roles: ["project_admin", "ghost"],
    });
    expect(m(store.workflowRule.create).mock.calls[0][0].data).toMatchObject({
      workspaceId: "w1",
      projectId: null,
      status: "done",
      kind: "roles",
      config: { roles: ["project_admin"] },
    });
  });

  it("merges into the status's rule of the same kind", async () => {
    m(store.workflowRule.findFirst).mockImplementation(async () =>
      row({ kind: "fields", config: { fields: ["assignee"] } }),
    );
    await addWorkflowRule("w1", null, "done", "fields", {
      fields: ["storyPoints"],
    });
    expect(store.workflowRule.create).not.toHaveBeenCalled();
    expect(m(store.workflowRule.update).mock.calls[0][0].data.config).toEqual({
      fields: ["assignee", "storyPoints"],
    });
  });

  it("a project's rule needs config.manage there and its own project", async () => {
    m(store.project.findUnique).mockImplementation(async () => ({
      workspaceId: "other",
    }));
    expect(await addWorkflowRule("w1", "p1", "done", "noBack")).toEqual({
      error: "not_found",
    });
    m(store.project.findUnique).mockImplementation(async () => ({
      workspaceId: "w1",
    }));
    await addWorkflowRule("w1", "p1", "done", "noBack");
    expect(m(requirePermission).mock.calls.at(-1)).toEqual([
      "config.manage",
      { projectId: "p1" },
    ]);
  });
});

describe("updateWorkflowRule", () => {
  it("removes the rule when nothing is left picked", async () => {
    m(store.workflowRule.findUnique).mockImplementation(async () =>
      row({ kind: "roles", config: { roles: ["project_admin"] } }),
    );
    await updateWorkflowRule("wr1", { roles: [] });
    expect(m(store.workflowRule.deleteMany).mock.calls[0][0]).toEqual({
      where: { id: "wr1" },
    });
  });
});

describe("setTransitionLocked", () => {
  it("adds the target to the status's block rule, creating it", async () => {
    await setTransitionLocked("w1", null, "in_review", "backlog", true);
    expect(m(store.workflowRule.create).mock.calls[0][0].data).toMatchObject({
      status: "in_review",
      kind: "block",
      config: { targets: ["backlog"] },
    });
  });

  it("deletes the block rule once its last target is allowed again", async () => {
    m(store.workflowRule.findFirst).mockImplementation(async () =>
      row({
        status: "in_review",
        kind: "block",
        config: { targets: ["todo"] },
      }),
    );
    await setTransitionLocked("w1", null, "in_review", "todo", false);
    expect(m(store.workflowRule.delete).mock.calls[0][0]).toEqual({
      where: { id: "wr1" },
    });
  });

  it("refuses a move to the same status", async () => {
    expect(await setTransitionLocked("w1", null, "todo", "todo", true)).toEqual(
      { error: "rule_invalid" },
    );
  });
});

describe("applyWorkflowTemplate", () => {
  it("replaces the scope's own rules with the template's", async () => {
    await applyWorkflowTemplate("w1", null, "review");
    expect(m(store.workflowRule.deleteMany).mock.calls[0][0]).toEqual({
      where: { workspaceId: "w1", projectId: null },
    });
    const data = m(store.workflowRule.createMany).mock.calls[0][0].data;
    expect(data).toContainEqual(
      expect.objectContaining({
        status: "done",
        kind: "onlyFrom",
        config: { from: ["in_review"] },
        template: "review",
      }),
    );
  });

  it("refuses an unknown template", async () => {
    expect(await applyWorkflowTemplate("w1", null, "chaos")).toEqual({
      error: "rule_invalid",
    });
  });
});

const ISSUE = {
  id: "i1",
  projectId: "p1",
  status: "todo",
  assigneeId: null,
  storyPoints: null,
  estimateHours: null,
  dueDate: null,
  labels: [],
  parentId: null,
  project: { workspaceId: "w1" },
};

describe("checkStatusMove", () => {
  it("allows everything without rules, without further queries", async () => {
    expect(await checkStatusMove(ISSUE, "done", "u1")).toEqual({ ok: true });
    expect(store.status.findMany).not.toHaveBeenCalled();
  });

  it("refuses a locked path, with a TransitionError from assert", async () => {
    m(store.workflowRule.findMany).mockImplementation(async () => [row({})]);
    expect(await checkStatusMove(ISSUE, "done", "u1")).toEqual({
      ok: false,
      reason: "blocked",
    });
    await expect(assertStatusMove(ISSUE, "done", "u1")).rejects.toBeInstanceOf(
      TransitionError,
    );
  });

  it("sees the fields the same patch sets", async () => {
    m(store.workflowRule.findMany).mockImplementation(async () => [
      row({
        status: "in_progress",
        kind: "fields",
        config: { fields: ["assignee"] },
      }),
    ]);
    expect(await checkStatusMove(ISSUE, "in_progress", "u1")).toEqual({
      ok: false,
      reason: "fields",
      missing: ["assignee"],
    });
    expect(
      await checkStatusMove(ISSUE, "in_progress", "u1", { assignee: "u2" }),
    ).toEqual({ ok: true });
  });

  it("checks the mover's project role; workflow managers pass", async () => {
    m(store.workflowRule.findMany).mockImplementation(async () => [
      row({ kind: "roles", config: { roles: ["project_admin"] } }),
    ]);
    expect(await checkStatusMove(ISSUE, "done", "u1")).toMatchObject({
      ok: false,
      reason: "role",
    });
    access.manage = true;
    expect(await checkStatusMove(ISSUE, "done", "u1")).toEqual({ ok: true });
  });

  it("counts open sub-issues only for a subIssuesDone rule", async () => {
    m(store.workflowRule.findMany).mockImplementation(async () => [
      row({ kind: "subIssuesDone", config: {} }),
    ]);
    m(store.issue.count).mockImplementation(async () => 2);
    expect(await checkStatusMove(ISSUE, "done", "u1")).toEqual({
      ok: false,
      reason: "subIssues",
    });
  });
});

describe("runArrivalAutomations", () => {
  it("assigns the mover when nobody is, unless the change assigned", async () => {
    m(store.workflowRule.findMany).mockImplementation(async () => [
      row({ status: "in_progress", kind: "assignMover", config: {} }),
    ]);
    await runArrivalAutomations(ISSUE, "in_progress", "u9");
    expect(m(store.issue.updateMany).mock.calls[0][0]).toEqual({
      where: { id: "i1", assigneeId: null },
      data: { assigneeId: "u9" },
    });
    m(store.issue.updateMany).mockClear();
    await runArrivalAutomations(ISSUE, "in_progress", "u9", true);
    expect(store.issue.updateMany).not.toHaveBeenCalled();
  });

  it("moves the parent along once all its sub-issues share the category", async () => {
    m(store.workflowRule.findMany).mockImplementation(async () => [
      row({ kind: "parentFollows", config: {} }),
    ]);
    m(store.issue.findUnique).mockImplementation(async () => ({
      status: "in_progress",
      closedAt: null,
      key: 1,
      title: "Parent",
      projectId: "p1",
      project: { workspaceId: "w1", prefix: "P" },
    }));
    m(store.issue.findMany).mockImplementation(async () => [
      { status: "done" },
      { status: "done" },
    ]);
    await runArrivalAutomations({ ...ISSUE, parentId: "parent" }, "done", "u1");
    const update = m(store.issue.updateMany).mock.calls[0][0];
    expect(update.where).toEqual({ id: "parent", status: "in_progress" });
    expect(update.data.status).toBe("done");
    expect(update.data.closedAt).toBeInstanceOf(Date);
  });

  const PARENT = {
    status: "in_progress",
    closedAt: null,
    key: 1,
    title: "Parent",
    projectId: "p2",
    reporterId: "u7",
    assigneeId: null,
    storyPoints: null,
    estimateHours: null,
    dueDate: null,
    labels: [],
    project: { workspaceId: "w1", prefix: "P" },
  };

  it("leaves a parent the mover may not edit", async () => {
    m(store.workflowRule.findMany).mockImplementation(async () => [
      row({ kind: "parentFollows", config: {} }),
    ]);
    m(store.issue.findUnique).mockImplementation(async () => PARENT);
    m(store.issue.findMany).mockImplementation(async () => [
      { status: "done" },
    ]);
    access.edit = false;
    await runArrivalAutomations({ ...ISSUE, parentId: "parent" }, "done", "u1");
    expect(store.issue.updateMany).not.toHaveBeenCalled();
  });

  it("leaves a parent its own project's rules keep out", async () => {
    m(store.workflowRule.findMany).mockImplementation(async () => [
      row({ kind: "parentFollows", config: {} }),
      // Done only from In Review: the parent sits in In Progress.
      row({ id: "wr2", projectId: "p2" }),
    ]);
    m(store.issue.findUnique).mockImplementation(async () => PARENT);
    m(store.issue.findMany).mockImplementation(async () => [
      { status: "done" },
    ]);
    await runArrivalAutomations({ ...ISSUE, parentId: "parent" }, "done", "u1");
    expect(store.issue.updateMany).not.toHaveBeenCalled();
  });

  it("leaves the parent while a sub-issue is elsewhere", async () => {
    m(store.workflowRule.findMany).mockImplementation(async () => [
      row({ kind: "parentFollows", config: {} }),
    ]);
    m(store.issue.findUnique).mockImplementation(async () => ({
      status: "in_progress",
      closedAt: null,
      projectId: "p1",
    }));
    m(store.issue.findMany).mockImplementation(async () => [
      { status: "done" },
      { status: "todo" },
    ]);
    await runArrivalAutomations({ ...ISSUE, parentId: "parent" }, "done", "u1");
    expect(store.issue.updateMany).not.toHaveBeenCalled();
  });
});
