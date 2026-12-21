import { beforeEach, describe, expect, it, mock } from "bun:test";

// Statuses, priorities and issue types belong to a workspace (BARY-280): the
// same key can mean another category elsewhere, and a project's own values
// stay hidden from someone who can't open that project. Mocks `@/lib/db` and
// `@/lib/permissions` — its own `bun test` invocation (`scripts/run-tests.ts`).

const mockProjectFindMany = mock();
const mockStatusFindMany = mock();
const mockPriorityFindMany = mock();
mock.module("@/lib/db", () => ({
  db: {
    project: { findMany: mockProjectFindMany },
    status: { findMany: mockStatusFindMany },
    priority: { findMany: mockPriorityFindMany },
  },
}));

const mockAccessible = mock(async () => new Set(["p-open"]));
const realPermissions = await import("@/lib/permissions");
mock.module("@/lib/permissions", () => ({
  ...realPermissions,
  canEnterWorkspace: mock(async () => true),
  accessibleProjectIds: mockAccessible,
}));

const { statusCategories, statusCategoryKey } = await import(
  "@/features/api-v1/queries"
);
const { listPrioritiesForUser, visibleWorkflowRows } = await import(
  "@/features/api-v1/options"
);
const { ensureWorkflowValues } = await import("@/lib/workflow-provision");

beforeEach(() => mock.clearAllMocks());

describe("statusCategories", () => {
  it("reads a shared key in each project's own workspace", async () => {
    mockProjectFindMany.mockResolvedValue([
      { id: "p1", workspaceId: "ws1" },
      { id: "p2", workspaceId: "ws2" },
    ]);
    mockStatusFindMany.mockResolvedValue([
      { workspaceId: "ws1", key: "review", category: "started" },
      { workspaceId: "ws2", key: "review", category: "completed" },
    ]);

    const map = await statusCategories([
      { projectId: "p1", status: "review" },
      { projectId: "p2", status: "review" },
    ]);

    expect(map.get(statusCategoryKey("p1", "review"))).toBe("started");
    expect(map.get(statusCategoryKey("p2", "review"))).toBe("completed");
  });

  it("leaves a key the workspace doesn't know without a category", async () => {
    mockProjectFindMany.mockResolvedValue([{ id: "p1", workspaceId: "ws1" }]);
    mockStatusFindMany.mockResolvedValue([
      { workspaceId: "ws2", key: "review", category: "completed" },
    ]);

    const map = await statusCategories([{ projectId: "p1", status: "review" }]);
    expect(map.size).toBe(0);
  });
});

describe("visible workflow values", () => {
  it("limits rows to workspace-wide ones and visible projects", async () => {
    expect(await visibleWorkflowRows("u1", "ws1")).toEqual({
      workspaceId: "ws1",
      OR: [{ projectId: null }, { projectId: { in: ["p-open"] } }],
    });
    expect(mockAccessible).toHaveBeenCalledWith("u1", "ws1");
  });

  it("keeps a priority's position at its level", async () => {
    mockPriorityFindMany.mockResolvedValue([
      {
        level: 0,
        key: "none",
        name: "None",
        color: "#999",
        projectId: null,
        hiddenIn: [],
      },
      {
        level: 3,
        key: "high",
        name: "High",
        color: "#f80",
        projectId: null,
        hiddenIn: [],
      },
    ]);
    const list = await listPrioritiesForUser("u1", "ws1");
    expect(list?.map((p) => [p.id, p.position])).toEqual([
      [0, 0],
      [3, 3],
    ]);
    expect(mockPriorityFindMany.mock.calls[0][0].where.OR).toEqual([
      { projectId: null },
      { projectId: { in: ["p-open"] } },
    ]);
  });
});

describe("ensureWorkflowValues", () => {
  function tx(workspaces: unknown[]) {
    return {
      workspace: { findMany: mock(async () => workspaces) },
      status: { createMany: mock(async () => ({ count: 0 })) },
      priority: { createMany: mock(async () => ({ count: 0 })) },
      issueType: { createMany: mock(async () => ({ count: 0 })) },
    };
  }

  it("fills only the catalogs a workspace is missing", async () => {
    const t = tx([
      { id: "ws1", _count: { statuses: 6, priorities: 0, issueTypes: 4 } },
    ]);
    // biome-ignore lint/suspicious/noExplicitAny: partial transaction client
    expect(await ensureWorkflowValues(t as any)).toBe(1);
    expect(t.status.createMany).not.toHaveBeenCalled();
    expect(t.issueType.createMany).not.toHaveBeenCalled();
    const args = t.priority.createMany.mock.calls[0] as unknown as [
      { data: { workspaceId: string }[]; skipDuplicates: boolean },
    ];
    expect(args[0].skipDuplicates).toBe(true);
    expect(args[0].data.every((r) => r.workspaceId === "ws1")).toBe(true);
  });

  it("does nothing when every workspace has its values", async () => {
    const t = tx([]);
    // biome-ignore lint/suspicious/noExplicitAny: partial transaction client
    expect(await ensureWorkflowValues(t as any)).toBe(0);
    expect(t.status.createMany).not.toHaveBeenCalled();
  });
});
