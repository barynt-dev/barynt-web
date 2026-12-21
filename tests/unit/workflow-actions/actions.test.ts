import { beforeEach, describe, expect, it, mock } from "bun:test";

// The workflow settings' server actions (BARY-282): who may call them, what
// they refuse, and how issues and filters follow a deleted or reordered
// value. Runs in its own process: it mocks `@/lib/permissions` and
// `@/lib/audit` entirely.

const tx = {
  status: {
    create: mock(),
    update: mock(),
    updateMany: mock(),
    delete: mock(),
  },
  priority: { update: mock(), delete: mock() },
  issueType: { delete: mock() },
  issue: { updateMany: mock() },
  savedView: { findMany: mock(async () => []), update: mock() },
  dashboardLayout: { findMany: mock(async () => []), update: mock() },
  customWidget: { findMany: mock(async () => []), update: mock() },
  issueLayoutSetting: { findMany: mock(async () => []), update: mock() },
  $executeRawUnsafe: mock(),
};

mock.module("@/lib/db", () => ({
  db: {
    status: {
      count: mock(),
      findUnique: mock(),
      findMany: mock(),
    },
    priority: { findUnique: mock(), findMany: mock() },
    issueType: { findUnique: mock(), count: mock() },
    issue: { count: mock() },
    $transaction: mock(async (arg: unknown) =>
      typeof arg === "function" ? (arg as (t: typeof tx) => unknown)(tx) : arg,
    ),
  },
}));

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
  updateStatus,
} from "@/features/workflow/actions";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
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

beforeEach(() => {
  mock.clearAllMocks();
  m(requirePermission).mockImplementation(async () => "u1");
  m(db.status.findMany).mockImplementation(async () => STATUSES);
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
    expect(tx.status.create).not.toHaveBeenCalled();
  });
});

describe("createStatus", () => {
  beforeEach(() => {
    m(db.status.count).mockImplementation(async () => STATUSES.length);
    m(db.status.findUnique).mockImplementation(async () => null);
  });

  it("goes after the last status of its category and makes room", async () => {
    expect(await createStatus("ws", input)).toEqual({ ok: true });
    expect(tx.status.updateMany).toHaveBeenCalledWith({
      where: { workspaceId: "ws", projectId: null, position: { gte: 3 } },
      data: { position: { increment: 1 } },
    });
    const data = m(tx.status.create).mock.calls[0][0].data;
    expect(data).toMatchObject({ key: "qa", position: 3, short: "QA" });
    expect(recordAudit).toHaveBeenCalled();
  });

  it("derives a free key from the name", async () => {
    m(db.status.findUnique).mockImplementation(
      async ({ where }: { where: { workspaceId_key: { key: string } } }) =>
        where.workspaceId_key.key === "qa" ? { id: "x" } : null,
    );
    await createStatus("ws", input);
    expect(m(tx.status.create).mock.calls[0][0].data.key).toBe("qa_2");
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
    m(db.status.count).mockImplementation(async () => 50);
    expect(await createStatus("ws", input)).toEqual({
      error: "limit_reached",
    });
  });
});

describe("keeping a done and an open status", () => {
  it("won't move the last completed status out of its category", async () => {
    m(db.status.findUnique).mockImplementation(async () =>
      status({ id: "s4", key: "done", category: "completed" }),
    );
    expect(
      await updateStatus("s4", { ...input, name: "Done", category: "started" }),
    ).toEqual({ error: "last_completed" });
    expect(tx.status.update).not.toHaveBeenCalled();
  });

  it("won't delete the last completed status", async () => {
    m(db.status.findUnique).mockImplementation(async () =>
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

  it("closes the issues of a status moved into a closed category", async () => {
    m(db.status.findUnique).mockImplementation(async () => status());
    await updateStatus("s3", {
      ...input,
      name: "In Progress",
      category: "canceled",
    });
    expect(tx.issue.updateMany).toHaveBeenCalledWith({
      where: {
        project: { workspaceId: "ws" },
        status: "in_progress",
        closedAt: null,
      },
      data: { closedAt: expect.any(Date) },
    });
  });
});

describe("deleteStatus", () => {
  it("needs a replacement while issues use it", async () => {
    m(db.status.findUnique).mockImplementation(async () => status());
    m(db.issue.count).mockImplementation(async () => 2);
    expect(await deleteStatus("s3")).toEqual({ error: "replacement_invalid" });
    expect(tx.status.delete).not.toHaveBeenCalled();
  });

  it("moves issues and filters to the replacement", async () => {
    const todo = status({ id: "s2", key: "todo", category: "unstarted" });
    m(db.status.findUnique).mockImplementation(
      async ({ where }: { where: { id?: string } }) =>
        where.id ? status() : todo,
    );
    m(db.issue.count).mockImplementation(async () => 2);
    m(tx.savedView.findMany).mockImplementation(async () => [
      {
        id: "v1",
        filter: { rules: [{ field: "status", value: ["in_progress"] }] },
        display: {},
      },
    ]);

    expect(await deleteStatus("s3", "todo")).toEqual({ ok: true });
    expect(tx.issue.updateMany).toHaveBeenCalledWith({
      where: {
        project: { workspaceId: "ws" },
        status: { in: ["in_progress"] },
      },
      data: { status: "todo" },
    });
    expect(tx.savedView.update).toHaveBeenCalledWith({
      where: { id: "v1" },
      data: {
        filter: { rules: [{ field: "status", value: ["todo"] }] },
        display: {},
      },
    });
    expect(tx.status.delete).toHaveBeenCalledWith({ where: { id: "s3" } });
  });

  it("refuses a project's own status as the replacement", async () => {
    m(db.status.findUnique).mockImplementation(
      async ({ where }: { where: { id?: string } }) =>
        where.id ? status() : status({ id: "p1", key: "p", projectId: "P" }),
    );
    m(db.issue.count).mockImplementation(async () => 1);
    expect(await deleteStatus("s3", "p")).toEqual({
      error: "replacement_invalid",
    });
  });
});

describe("priorities", () => {
  const PRIORITIES = [
    { id: "p0", level: 0 },
    { id: "p1", level: 1 },
    { id: "p2", level: 2 },
    { id: "p3", level: 3 },
  ];

  it("swaps levels and moves issues with one CASE update", async () => {
    m(db.priority.findMany).mockImplementation(async () => PRIORITIES);
    expect(await reorderPriorities("ws", ["p1", "p3", "p2"])).toEqual({
      ok: true,
    });
    // The final levels: p3 takes 2, p2 takes 3.
    const final = m(tx.priority.update)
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
    const [sql, ...params] = m(tx.$executeRawUnsafe).mock.calls[0];
    expect(sql).toContain("CASE");
    expect(params).toEqual(["ws", 2, 3, 3, 2, 2, 3]);
  });

  it("only reorders the workspace-wide priorities", async () => {
    m(db.priority.findMany).mockImplementation(async () => PRIORITIES);
    await reorderPriorities("ws", ["p1", "p2", "p3"]);
    expect(m(db.priority.findMany).mock.calls[0][0].where).toEqual({
      workspaceId: "ws",
      projectId: null,
    });
    // Same order: nothing to write.
    expect(tx.priority.update).not.toHaveBeenCalled();
  });

  it("refuses an incomplete order", async () => {
    m(db.priority.findMany).mockImplementation(async () => PRIORITIES);
    expect(await reorderPriorities("ws", ["p1", "p2"])).toEqual({
      error: "not_found",
    });
    expect(await reorderPriorities("ws", ["p1", "p1", "p2"])).toEqual({
      error: "not_found",
    });
  });

  it("keeps 'no priority'", async () => {
    m(db.priority.findUnique).mockImplementation(async () => ({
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
    m(db.priority.findUnique).mockImplementation(
      async ({ where }: { where: { id?: string } }) =>
        where.id
          ? { id: "p3", level: 3, projectId: null, workspaceId: "ws" }
          : { id: "p0", level: 0, projectId: null, workspaceId: "ws" },
    );
    expect(await deletePriority("p3")).toEqual({ ok: true });
    expect(tx.issue.updateMany).toHaveBeenCalledWith({
      where: { project: { workspaceId: "ws" }, priority: { in: [3] } },
      data: { priority: 0 },
    });
  });
});

describe("deleteIssueType", () => {
  it("keeps the last type", async () => {
    m(db.issueType.findUnique).mockImplementation(async () => ({
      id: "t1",
      key: "bug",
      workspaceId: "ws",
      projectId: null,
    }));
    m(db.issueType.count).mockImplementation(async () => 0);
    expect(await deleteIssueType("t1", "feature")).toEqual({
      error: "last_type",
    });
  });
});
