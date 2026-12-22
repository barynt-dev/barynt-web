import { beforeEach, describe, expect, it, mock } from "bun:test";

// The workflow settings' server actions (BARY-282): who may call them, what
// they refuse, and how issues and filters follow a deleted or reordered
// value. Runs in its own process: it mocks `@/lib/permissions` and
// `@/lib/audit` entirely.

// One object for `db` and the transaction: the actions read and write
// through the transaction once they hold the workspace's workflow lock.
const store = {
  status: {
    count: mock(),
    findUnique: mock(),
    findFirst: mock(),
    findMany: mock(),
    create: mock(),
    update: mock(),
    updateMany: mock(),
    delete: mock(),
  },
  priority: {
    count: mock(),
    findUnique: mock(),
    findFirst: mock(),
    findMany: mock(),
    create: mock(),
    update: mock(),
    delete: mock(),
  },
  issueType: { findUnique: mock(), count: mock(), delete: mock() },
  project: { findUnique: mock() },
  projectHiddenStatus: {
    upsert: mock(),
    deleteMany: mock(),
    findMany: mock(async () => []),
  },
  projectHiddenPriority: { upsert: mock(), deleteMany: mock() },
  projectHiddenIssueType: {
    upsert: mock(),
    deleteMany: mock(),
    findMany: mock(async () => []),
  },
  issue: {
    count: mock(),
    findMany: mock(async () => []),
    updateMany: mock(),
  },
  issueStatusEvent: { createMany: mock() },
  // The rules on a deleted status go with it (BARY-285).
  workflowRule: { deleteMany: mock() },
  savedView: { findMany: mock(async () => []), update: mock() },
  dashboardLayout: { findMany: mock(async () => []), update: mock() },
  customWidget: { findMany: mock(async () => []), update: mock() },
  issueLayoutSetting: { findMany: mock(async () => []), update: mock() },
  issueViewPreference: { findMany: mock(async () => []), update: mock() },
  myIssuesViewPreference: { findMany: mock(async () => []), update: mock() },
  savedViewUserState: { findMany: mock(async () => []), update: mock() },
  $executeRaw: mock(async () => 0),
  $executeRawUnsafe: mock(),
  $transaction: mock(async (fn: (t: unknown) => unknown) => fn(store)),
};

mock.module("@/lib/db", () => ({ db: store }));

class PermissionError extends Error {}
mock.module("@/lib/permissions", () => ({
  requirePermission: mock(async () => "u1"),
  PermissionError,
}));
mock.module("@/lib/audit", () => ({ recordAudit: mock(async () => {}) }));
mock.module("@/lib/realtime/store", () => ({ recordProjectChange: mock() }));
mock.module("next/cache", () => ({ revalidatePath: mock() }));

import {
  createStatus,
  deleteIssueType,
  deletePriority,
  deleteStatus,
  reorderPriorities,
  reorderStatuses,
  setWorkflowValueHidden,
  updateStatus,
} from "@/features/workflow/actions";
import { recordAudit } from "@/lib/audit";
import { requirePermission } from "@/lib/permissions";

// biome-ignore lint/suspicious/noExplicitAny: mocks are loosely typed
const m = (fn: unknown) => fn as any;

const STATUSES = [
  { id: "s1", key: "backlog", category: "backlog", position: 0 },
  { id: "s2", key: "todo", category: "unstarted", position: 1 },
  { id: "s3", key: "in_progress", category: "started", position: 2 },
  { id: "s4", key: "done", category: "completed", position: 3 },
  { id: "s5", key: "canceled", category: "canceled", position: 4 },
];

const status = (over: Record<string, unknown> = {}) => ({
  id: "s3",
  workspaceId: "ws",
  projectId: null,
  key: "in_progress",
  name: "In Progress",
  category: "started",
  position: 2,
  ...over,
});

const input = {
  name: "QA",
  color: "#00aa00",
  icon: null,
  category: "started" as const,
  isColumn: true,
  isDefault: false,
};

/** A `findFirst` over `rows` that honours the where's plain fields
 *  (`workspaceId`, `projectId`, `key`, `id`). */
const firstOf =
  (rows: Record<string, unknown>[]) =>
  async ({ where }: { where: Record<string, unknown> }) =>
    rows.find((row) =>
      Object.entries(where).every(([k, v]) =>
        typeof v === "object" && v !== null ? true : row[k] === v,
      ),
    ) ?? null;

/** The positions written by `status.update`, as `[id, position]`. */
const positions = () =>
  m(store.status.update)
    .mock.calls.filter(
      (c: [{ data: { position?: number } }]) =>
        c[0].data.position !== undefined,
    )
    .map((c: [{ where: { id: string }; data: { position: number } }]) => [
      c[0].where.id,
      c[0].data.position,
    ]);

beforeEach(() => {
  mock.clearAllMocks();
  m(requirePermission).mockImplementation(async () => "u1");
  m(store.status.findMany).mockImplementation(async () => STATUSES);
  m(store.issue.findMany).mockImplementation(async () => []);
  m(store.savedView.findMany).mockImplementation(async () => []);
  m(store.projectHiddenStatus.findMany).mockImplementation(async () => []);
  m(store.projectHiddenIssueType.findMany).mockImplementation(async () => []);
});

describe("permissions", () => {
  it("needs config.manage in the workspace", async () => {
    m(requirePermission).mockImplementation(async () => {
      throw new PermissionError("no");
    });
    await expect(createStatus("ws", input)).rejects.toThrow("no");
    expect(requirePermission).toHaveBeenCalledWith("config.manage", {
      workspaceId: "ws",
    });
    expect(store.status.create).not.toHaveBeenCalled();
  });
});

describe("the workflow lock", () => {
  it("takes the workspace's lock before reading", async () => {
    m(store.status.count).mockImplementation(async () => 5);
    m(store.status.findUnique).mockImplementation(async () => null);
    await createStatus("ws", input);
    const [strings, key] = m(store.$executeRaw).mock.calls[0];
    expect(strings.join("?")).toContain("pg_advisory_xact_lock");
    expect(key).toBe("workflow:ws");
  });
});

describe("createStatus", () => {
  beforeEach(() => {
    m(store.status.count).mockImplementation(async () => STATUSES.length);
    m(store.status.findUnique).mockImplementation(async () => null);
  });

  it("goes after the last status of its category", async () => {
    const created = () => m(store.status.create).mock.calls[0][0].data.id;
    m(store.status.findMany).mockImplementation(async () => [
      ...STATUSES,
      { id: created(), category: "started", position: 5 },
    ]);
    expect(await createStatus("ws", input)).toEqual({ ok: true });
    expect(m(store.status.create).mock.calls[0][0].data).toMatchObject({
      key: "qa",
      short: "QA",
    });
    expect(positions()).toEqual([
      [created(), 3],
      ["s4", 4],
      ["s5", 5],
    ]);
    expect(recordAudit).toHaveBeenCalled();
  });

  it("derives a free key from the name", async () => {
    m(store.status.findUnique).mockImplementation(
      async ({ where }: { where: { workspaceId_key: { key: string } } }) =>
        where.workspaceId_key.key === "qa" ? { id: "x" } : null,
    );
    await createStatus("ws", input);
    expect(m(store.status.create).mock.calls[0][0].data.key).toBe("qa_2");
  });

  it("only clears the default of workspace-wide statuses", async () => {
    await createStatus("ws", { ...input, isDefault: true });
    expect(m(store.status.updateMany).mock.calls[0][0].where).toMatchObject({
      workspaceId: "ws",
      projectId: null,
      isDefault: true,
    });
  });

  it("refuses bad input", async () => {
    expect(await createStatus("ws", { ...input, name: " " })).toEqual({
      error: "name_invalid",
    });
    expect(await createStatus("ws", { ...input, color: "red" })).toEqual({
      error: "color_invalid",
    });
    expect(
      await createStatus("ws", { ...input, icon: "lucide:not-an-icon" }),
    ).toEqual({ error: "icon_invalid" });
    expect(
      await createStatus("ws", { ...input, category: "nope" as never }),
    ).toEqual({ error: "category_invalid" });
  });

  it("stops at the limit", async () => {
    m(store.status.count).mockImplementation(async () => 50);
    expect(await createStatus("ws", input)).toEqual({
      error: "limit_reached",
    });
  });
});

describe("keeping a done and an open status", () => {
  it("won't move the last completed status out of its category", async () => {
    m(store.status.findUnique).mockImplementation(async () =>
      status({ id: "s4", key: "done", category: "completed" }),
    );
    expect(
      await updateStatus("s4", { ...input, name: "Done", category: "started" }),
    ).toEqual({ error: "last_completed" });
    expect(store.status.update).not.toHaveBeenCalled();
  });

  it("won't delete the last completed status", async () => {
    m(store.status.findUnique).mockImplementation(async () =>
      status({ id: "s4", key: "done", category: "completed" }),
    );
    expect(await deleteStatus("s4", "todo")).toEqual({
      error: "last_completed",
    });
  });

  it("won't reorder every open status away", async () => {
    const order = STATUSES.map((s) => ({
      id: s.id,
      category: "completed" as const,
    }));
    expect(await reorderStatuses("ws", order)).toEqual({ error: "last_open" });
  });

  it("refuses an order with a status twice", async () => {
    const order = [
      ...STATUSES.map((s) => ({ id: s.id, category: s.category as never })),
      { id: "s4", category: "started" as const },
    ];
    expect(await reorderStatuses("ws", order)).toEqual({ error: "not_found" });
    expect(store.status.update).not.toHaveBeenCalled();
  });
});

describe("changing a status's category", () => {
  beforeEach(() => {
    m(store.status.findUnique).mockImplementation(async () => status());
    m(store.issue.findMany).mockImplementation(async () => [{ id: "i1" }]);
  });

  it("closes its issues and notes the move", async () => {
    await updateStatus("s3", {
      ...input,
      name: "In Progress",
      category: "canceled",
    });
    expect(store.issue.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ["i1"] }, closedAt: null },
      data: { closedAt: expect.any(Date) },
    });
    expect(store.issueStatusEvent.createMany).toHaveBeenCalledWith({
      data: [
        {
          issueId: "i1",
          fromStatus: "in_progress",
          toStatus: "in_progress",
          fromCategory: "started",
          toCategory: "canceled",
        },
      ],
    });
  });

  it("moves it to the end of its new category on the board", async () => {
    m(store.status.findMany).mockImplementation(async () =>
      STATUSES.map((s) => (s.id === "s3" ? { ...s, category: "canceled" } : s)),
    );
    await updateStatus("s3", {
      ...input,
      name: "In Progress",
      category: "canceled",
    });
    expect(positions()).toEqual([
      ["s4", 2],
      ["s5", 3],
      ["s3", 4],
    ]);
  });
});

describe("deleteStatus", () => {
  it("needs a replacement while issues use it", async () => {
    m(store.status.findUnique).mockImplementation(async () => status());
    m(store.issue.count).mockImplementation(async () => 2);
    expect(await deleteStatus("s3")).toEqual({ error: "replacement_invalid" });
    expect(store.status.delete).not.toHaveBeenCalled();
  });

  it("moves issues, their history and filters to the replacement", async () => {
    const todo = status({ id: "s2", key: "todo", category: "unstarted" });
    m(store.status.findUnique).mockImplementation(async () => status());
    m(store.status.findFirst).mockImplementation(firstOf([status(), todo]));
    m(store.issue.count).mockImplementation(async () => 1);
    m(store.issue.findMany).mockImplementation(async () => [{ id: "i1" }]);
    m(store.savedView.findMany).mockImplementation(async () => [
      {
        id: "v1",
        filter: { rules: [{ field: "status", value: ["in_progress"] }] },
        display: { hiddenGroups: ["status:in_progress"] },
      },
    ]);

    expect(await deleteStatus("s3", "todo")).toEqual({ ok: true });
    expect(store.issue.updateMany).toHaveBeenCalledWith({
      where: {
        project: { workspaceId: "ws" },
        status: { in: ["in_progress"] },
      },
      data: { status: "todo" },
    });
    expect(m(store.issueStatusEvent.createMany).mock.calls[0][0].data).toEqual([
      {
        issueId: "i1",
        fromStatus: "in_progress",
        toStatus: "todo",
        fromCategory: "started",
        toCategory: "unstarted",
      },
    ]);
    expect(store.savedView.update).toHaveBeenCalledWith({
      where: { id: "v1" },
      data: {
        filter: { rules: [{ field: "status", value: ["todo"] }] },
        display: { hiddenGroups: ["status:todo"] },
      },
    });
    expect(store.status.delete).toHaveBeenCalledWith({ where: { id: "s3" } });
    // Its workflow rules go with it (BARY-285).
    expect(m(store.workflowRule.deleteMany).mock.calls.at(-1)[0]).toEqual({
      where: { workspaceId: "ws", status: "in_progress" },
    });
  });

  it("refuses a project's own status as the replacement, even unused", async () => {
    m(store.status.findUnique).mockImplementation(async () => status());
    m(store.status.findFirst).mockImplementation(
      firstOf([status({ id: "p1", key: "p", projectId: "P" })]),
    );
    m(store.issue.count).mockImplementation(async () => 0);
    expect(await deleteStatus("s3", "p")).toEqual({
      error: "replacement_invalid",
    });
  });
});

describe("priorities", () => {
  const PRIORITIES = [
    { id: "p0", level: 0, projectId: null },
    { id: "p1", level: 1, projectId: null },
    { id: "p2", level: 2, projectId: null },
    { id: "p3", level: 3, projectId: null },
  ];

  it("swaps levels and moves issues with one CASE update", async () => {
    m(store.priority.findMany).mockImplementation(async () => PRIORITIES);
    expect(await reorderPriorities("ws", ["p1", "p3", "p2"])).toEqual({
      ok: true,
    });
    // The final levels: p3 takes 2, p2 takes 3.
    const final = m(store.priority.update)
      .mock.calls.slice(3)
      .map((c: [{ where: { id: string }; data: { level: number } }]) => [
        c[0].where.id,
        c[0].data.level,
      ]);
    expect(final).toEqual([
      ["p1", 1],
      ["p2", 3],
      ["p3", 2],
    ]);
    const [sql, ...params] = m(store.$executeRawUnsafe).mock.calls[0];
    expect(sql).toContain("CASE");
    expect(params).toEqual(["ws", 2, 3, 3, 2, 2, 3]);
    expect(recordAudit).toHaveBeenCalled();
  });

  it("leaves a project's own priorities and parks below every level", async () => {
    m(store.priority.findMany).mockImplementation(async () => [
      ...PRIORITIES,
      { id: "px", level: -1001, projectId: "P" },
    ]);
    await reorderPriorities("ws", ["p2", "p1", "p3"]);
    const parked = m(store.priority.update)
      .mock.calls.slice(0, 3)
      .map((c: [{ data: { level: number } }]) => c[0].data.level);
    expect(parked.every((level: number) => level < -1001)).toBe(true);
    expect(
      m(store.priority.update).mock.calls.some(
        (c: [{ where: { id: string } }]) => c[0].where.id === "px",
      ),
    ).toBe(false);
  });

  it("writes nothing when the order didn't change", async () => {
    m(store.priority.findMany).mockImplementation(async () => PRIORITIES);
    expect(await reorderPriorities("ws", ["p1", "p2", "p3"])).toEqual({
      ok: true,
    });
    expect(store.priority.update).not.toHaveBeenCalled();
  });

  it("refuses an incomplete order", async () => {
    m(store.priority.findMany).mockImplementation(async () => PRIORITIES);
    expect(await reorderPriorities("ws", ["p1", "p2"])).toEqual({
      error: "not_found",
    });
    expect(await reorderPriorities("ws", ["p1", "p1", "p2"])).toEqual({
      error: "not_found",
    });
  });

  it("keeps 'no priority'", async () => {
    m(store.priority.findUnique).mockImplementation(async () => ({
      id: "p0",
      level: 0,
      projectId: null,
      workspaceId: "ws",
    }));
    expect(await deletePriority("p0")).toEqual({
      error: "no_priority_locked",
    });
  });

  it("moves issues to 'no priority' by default", async () => {
    m(store.priority.findUnique).mockImplementation(async () => ({
      id: "p3",
      level: 3,
      projectId: null,
      workspaceId: "ws",
    }));
    expect(await deletePriority("p3")).toEqual({ ok: true });
    expect(store.issue.updateMany).toHaveBeenCalledWith({
      where: { project: { workspaceId: "ws" }, priority: { in: [3] } },
      data: { priority: 0 },
    });
  });

  it("takes the replacement by row id, at its current level", async () => {
    const p3 = { id: "p3", level: 3, projectId: null, workspaceId: "ws" };
    const p1 = { id: "p1", level: 1, projectId: null, workspaceId: "ws" };
    m(store.priority.findUnique).mockImplementation(async () => p3);
    m(store.priority.findFirst).mockImplementation(firstOf([p3, p1]));
    await deletePriority("p3", "p1");
    expect(store.issue.updateMany).toHaveBeenCalledWith({
      where: { project: { workspaceId: "ws" }, priority: { in: [3] } },
      data: { priority: 1 },
    });
  });

  it("refuses a replacement from another workspace", async () => {
    const p3 = { id: "p3", level: 3, projectId: null, workspaceId: "ws" };
    const o1 = { id: "o1", level: 1, projectId: null, workspaceId: "other" };
    m(store.priority.findUnique).mockImplementation(async () => p3);
    m(store.priority.findFirst).mockImplementation(firstOf([p3, o1]));
    expect(await deletePriority("p3", "o1")).toEqual({
      error: "replacement_invalid",
    });
  });
});

describe("deleteIssueType", () => {
  it("keeps the last type", async () => {
    m(store.issueType.findUnique).mockImplementation(async () => ({
      id: "t1",
      key: "bug",
      workspaceId: "ws",
      projectId: null,
    }));
    m(store.issueType.count).mockImplementation(async () => 0);
    expect(await deleteIssueType("t1", "feature")).toEqual({
      error: "last_type",
    });
  });
});

// BARY-283: a project's own values and the workspace values it hides.
describe("project scope", () => {
  beforeEach(() => {
    m(store.project.findUnique).mockImplementation(
      async ({ where }: { where: { id: string } }) =>
        where.id === "P" ? { workspaceId: "ws" } : null,
    );
  });

  it("creates a project's status under the project's own permission", async () => {
    m(store.status.count).mockImplementation(async () => 0);
    m(store.status.findUnique).mockImplementation(async () => null);
    expect(await createStatus("ignored", input, "P")).toEqual({ ok: true });
    expect(requirePermission).toHaveBeenCalledWith("config.manage", {
      projectId: "P",
    });
    const data = m(store.status.create).mock.calls[0][0].data;
    // The workspace comes from the project, not from the caller.
    expect(data.workspaceId).toBe("ws");
    expect(data.projectId).toBe("P");
    // The limit counts the project's own values only.
    expect(m(store.status.count).mock.calls[0][0].where).toEqual({
      workspaceId: "ws",
      projectId: "P",
    });
  });

  it("refuses an unknown project", async () => {
    expect(await createStatus("ws", input, "nope")).toEqual({
      error: "not_found",
    });
    expect(store.status.create).not.toHaveBeenCalled();
  });

  it("hides a workspace status in a project", async () => {
    m(store.status.findUnique).mockImplementation(async () =>
      status({ id: "s2", key: "todo", category: "unstarted" }),
    );
    expect(await setWorkflowValueHidden("status", "s2", "P", true)).toEqual({
      ok: true,
    });
    expect(store.projectHiddenStatus.upsert).toHaveBeenCalledWith({
      where: { projectId_statusId: { projectId: "P", statusId: "s2" } },
      create: { projectId: "P", statusId: "s2" },
      update: {},
    });
    expect(await setWorkflowValueHidden("status", "s2", "P", false)).toEqual({
      ok: true,
    });
    expect(store.projectHiddenStatus.deleteMany).toHaveBeenCalledWith({
      where: { projectId: "P", statusId: "s2" },
    });
  });

  it("won't hide a project's last completed status", async () => {
    m(store.status.findUnique).mockImplementation(async () =>
      status({ id: "s4", key: "done", category: "completed" }),
    );
    expect(await setWorkflowValueHidden("status", "s4", "P", true)).toEqual({
      error: "last_completed",
    });
    expect(store.projectHiddenStatus.upsert).not.toHaveBeenCalled();
  });

  it("only hides workspace values, never 'no priority'", async () => {
    m(store.status.findUnique).mockImplementation(async () =>
      status({ projectId: "P" }),
    );
    expect(await setWorkflowValueHidden("status", "s3", "P", true)).toEqual({
      error: "not_found",
    });
    m(store.priority.findUnique).mockImplementation(async () => ({
      id: "p0",
      level: 0,
      projectId: null,
      workspaceId: "ws",
    }));
    expect(await setWorkflowValueHidden("priority", "p0", "P", true)).toEqual({
      error: "no_priority_locked",
    });
  });

  it("won't hide a value in another workspace's project", async () => {
    m(store.status.findUnique).mockImplementation(async () =>
      status({ workspaceId: "other" }),
    );
    expect(await setWorkflowValueHidden("status", "s3", "P", true)).toEqual({
      error: "not_found",
    });
  });

  it("keeps a project's last offered type", async () => {
    m(store.issueType.findUnique).mockImplementation(async () => ({
      id: "t1",
      workspaceId: "ws",
      projectId: null,
      key: "task",
      name: "Task",
    }));
    m(store.issueType.count).mockImplementation(async () => 0);
    expect(await setWorkflowValueHidden("type", "t1", "P", true)).toEqual({
      error: "last_type",
    });
  });
});

// A workspace change must not leave a project that hides some workspace
// values without a done status or a type (BARY-283 review).
describe("projects that hide workspace values", () => {
  it("won't delete the done status a project leans on", async () => {
    // The workspace has two done statuses; project P hides the other one.
    const rows = [
      ...STATUSES,
      { id: "s6", key: "shipped", category: "completed", position: 5 },
    ];
    m(store.status.findMany).mockImplementation(
      async ({ where }: { where: { OR?: unknown } }) =>
        where.OR ? rows.filter((r) => r.id !== "s6") : rows,
    );
    m(store.projectHiddenStatus.findMany).mockImplementation(async () => [
      { projectId: "P" },
    ]);
    m(store.status.findUnique).mockImplementation(async () =>
      status({ id: "s4", key: "done", category: "completed" }),
    );
    m(store.issue.count).mockImplementation(async () => 0);
    expect(await deleteStatus("s4")).toEqual({ error: "last_completed" });
    expect(store.status.delete).not.toHaveBeenCalled();
  });

  it("won't delete the only type a project still offers", async () => {
    m(store.issueType.findUnique).mockImplementation(async () => ({
      id: "t1",
      workspaceId: "ws",
      projectId: null,
      key: "task",
      name: "Task",
    }));
    m(store.projectHiddenIssueType.findMany).mockImplementation(async () => [
      { projectId: "P" },
    ]);
    m(store.issueType.count).mockImplementation(
      async ({ where }: { where: { OR?: unknown } }) => (where.OR ? 0 : 3),
    );
    expect(await deleteIssueType("t1")).toEqual({ error: "last_type" });
  });

  it("refuses a malformed hide call", async () => {
    expect(
      await setWorkflowValueHidden("label" as never, "t1", "P", true),
    ).toEqual({ error: "not_found" });
    expect(
      await setWorkflowValueHidden("type", "t1", "P", "yes" as never),
    ).toEqual({ error: "not_found" });
  });
});
