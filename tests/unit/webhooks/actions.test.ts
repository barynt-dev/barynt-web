import { beforeEach, describe, expect, it, mock } from "bun:test";

// ── Mocks ─────────────────────────────────────────────────────────────────────

const mockWebhookCreate = mock();
const mockWebhookFindUnique = mock();
const mockWebhookUpdate = mock();
const mockWebhookDelete = mock();
const mockProjectFindMany = mock();
const mockLinkDelete = mock();
const mockLinkCreate = mock();
const mockLinkFindMany = mock();

const mockDb: Record<string, unknown> = {
  webhook: {
    create: mockWebhookCreate,
    findUnique: mockWebhookFindUnique,
    update: mockWebhookUpdate,
    delete: mockWebhookDelete,
  },
  webhookProject: {
    deleteMany: mockLinkDelete,
    createMany: mockLinkCreate,
    findMany: mockLinkFindMany,
  },
  project: { findMany: mockProjectFindMany },
  $executeRaw: async () => 1,
  $transaction: (arg: unknown) =>
    typeof arg === "function"
      ? (arg as (tx: unknown) => Promise<unknown>)(mockDb)
      : Promise.all(arg as Promise<unknown>[]),
};
mock.module("@/lib/db", () => ({ db: mockDb }));

const mockRequirePermission = mock();
const mockAccessible = mock();
mock.module("@/lib/permissions", () => ({
  requirePermission: mockRequirePermission,
  accessibleProjectIds: mockAccessible,
  canEnterWorkspace: async () => true,
  PermissionError: class PermissionError extends Error {},
}));

mock.module("next/cache", () => ({ revalidatePath: mock() }));

import {
  createWebhook,
  deleteWebhook,
  setWebhookEnabled,
  setWebhookProjects,
} from "@/features/webhooks/actions";

const ME = "u-me";
const WORKSPACE_ID = "ws-1";

function reset() {
  for (const m of [
    mockWebhookCreate,
    mockWebhookFindUnique,
    mockWebhookUpdate,
    mockWebhookDelete,
    mockRequirePermission,
    mockAccessible,
    mockProjectFindMany,
    mockLinkDelete,
    mockLinkCreate,
    mockLinkFindMany,
  ]) {
    m.mockReset();
  }
  mockLinkFindMany.mockResolvedValue([]);
  mockRequirePermission.mockResolvedValue(ME);
  mockWebhookCreate.mockResolvedValue({ id: "wh-1" });
  mockWebhookFindUnique.mockResolvedValue({
    workspaceId: WORKSPACE_ID,
    projects: [],
  });
  // I see both projects of the workspace, so "all" is mine to give.
  mockAccessible.mockResolvedValue(new Set(["p-1", "p-2"]));
  mockProjectFindMany.mockResolvedValue([{ id: "p-1" }, { id: "p-2" }]);
  for (const m of [mockLinkDelete, mockLinkCreate, mockWebhookUpdate])
    m.mockResolvedValue({});
}

describe("createWebhook()", () => {
  beforeEach(reset);

  it("requires webhook.manage on the workspace", async () => {
    await createWebhook(WORKSPACE_ID, {
      url: "https://example.com/hook",
      events: ["issue.created"],
      projects: "all",
    });
    expect(mockRequirePermission).toHaveBeenCalledWith("webhook.manage", {
      workspaceId: WORKSPACE_ID,
    });
  });

  it("rejects an empty url", async () => {
    const result = await createWebhook(WORKSPACE_ID, {
      url: "  ",
      events: ["issue.created"],
      projects: "all",
    });
    expect(result).toEqual({ error: "URL is required." });
    expect(mockWebhookCreate).not.toHaveBeenCalled();
  });

  it("rejects a malformed url", async () => {
    const result = await createWebhook(WORKSPACE_ID, {
      url: "not a url",
      events: ["issue.created"],
      projects: "all",
    });
    expect("error" in result).toBe(true);
    expect(mockWebhookCreate).not.toHaveBeenCalled();
  });

  it("rejects a non-http(s) url", async () => {
    const result = await createWebhook(WORKSPACE_ID, {
      url: "ftp://example.com/hook",
      events: ["issue.created"],
      projects: "all",
    });
    expect("error" in result).toBe(true);
    expect(mockWebhookCreate).not.toHaveBeenCalled();
  });

  it("requires at least one event", async () => {
    const result = await createWebhook(WORKSPACE_ID, {
      url: "https://example.com/hook",
      events: [],
      projects: "all",
    });
    expect(result).toEqual({ error: "Select at least one event." });
    expect(mockWebhookCreate).not.toHaveBeenCalled();
  });

  it("drops anything that isn't a recognized event", async () => {
    await createWebhook(WORKSPACE_ID, {
      url: "https://example.com/hook",
      // biome-ignore lint/suspicious/noExplicitAny: exercising the runtime guard against a bad value from outside the type system
      events: ["issue.created", "totally.made.up" as any],
      projects: "all",
    });
    expect(mockWebhookCreate.mock.calls[0][0].data.events).toEqual([
      "issue.created",
    ]);
  });

  it("returns the raw secret exactly once, never persists it in the clear as anything but the stored field", async () => {
    const result = await createWebhook(WORKSPACE_ID, {
      url: "https://example.com/hook",
      events: ["issue.created"],
      projects: "all",
    });
    expect("secret" in result).toBe(true);
    if ("secret" in result) {
      expect(typeof result.secret).toBe("string");
      expect(result.secret.length).toBeGreaterThan(0);
      expect(mockWebhookCreate).toHaveBeenCalledWith({
        data: {
          workspaceId: WORKSPACE_ID,
          url: "https://example.com/hook",
          secret: result.secret,
          events: ["issue.created"],
          createdById: ME,
          allProjects: true,
          projects: { create: [] },
        },
        select: { id: true },
      });
    }
  });
});

describe("createWebhook() — projects (BARY-265)", () => {
  beforeEach(reset);

  const create = (projects: "all" | string[]) =>
    createWebhook(WORKSPACE_ID, {
      url: "https://example.com/hook",
      events: ["issue.created"],
      projects,
    });

  it("stores the picked projects", async () => {
    await create(["p-1"]);
    expect(mockWebhookCreate.mock.calls[0][0].data).toMatchObject({
      allProjects: false,
      projects: { create: [{ projectId: "p-1" }] },
    });
  });

  it("refuses all projects to someone who doesn't see every one", async () => {
    mockAccessible.mockResolvedValue(new Set(["p-1"]));
    expect(await create("all")).toHaveProperty("error");
    expect(mockWebhookCreate).not.toHaveBeenCalled();
  });

  it("compares projects by id, not by count", async () => {
    // As many visible projects as the workspace has — but one of them is
    // gone and another one is hidden.
    mockAccessible.mockResolvedValue(new Set(["p-1", "p-deleted"]));
    expect(await create("all")).toHaveProperty("error");
  });

  it("refuses a project its author can't see", async () => {
    mockAccessible.mockResolvedValue(new Set(["p-1"]));
    expect(await create(["p-2"])).toHaveProperty("error");
    expect(mockWebhookCreate).not.toHaveBeenCalled();
  });

  it("needs at least one project", async () => {
    expect(await create([])).toEqual({ error: "Select at least one project." });
  });
});

describe("setWebhookProjects()", () => {
  beforeEach(reset);

  it("requires webhook.manage on the webhook's workspace", async () => {
    await setWebhookProjects("wh-1", ["p-1"]);
    expect(mockRequirePermission).toHaveBeenCalledWith("webhook.manage", {
      workspaceId: WORKSPACE_ID,
    });
  });

  it("replaces the selection and leaves the legacy rights behind", async () => {
    expect(await setWebhookProjects("wh-1", ["p-2"])).toEqual({ ok: true });
    expect(mockLinkDelete).toHaveBeenCalledWith({
      where: { webhookId: "wh-1" },
    });
    expect(mockLinkCreate.mock.calls[0][0].data).toEqual([
      { webhookId: "wh-1", projectId: "p-2" },
    ]);
    expect(mockWebhookUpdate).toHaveBeenCalledWith({
      where: { id: "wh-1" },
      data: { allProjects: false, legacyScope: false },
    });
  });

  it('keeps hidden projects when narrowing "all projects"', async () => {
    mockAccessible.mockResolvedValue(new Set(["p-1"]));
    mockWebhookFindUnique.mockResolvedValue({
      workspaceId: WORKSPACE_ID,
      allProjects: true,
    });

    await setWebhookProjects("wh-1", ["p-1"]);

    expect(mockLinkCreate.mock.calls[0][0].data).toEqual([
      { webhookId: "wh-1", projectId: "p-1" },
      { webhookId: "wh-1", projectId: "p-2" },
    ]);
  });

  it("keeps picked projects the author can't see", async () => {
    mockAccessible.mockResolvedValue(new Set(["p-1"]));
    // Read inside the locked transaction, not before it.
    mockLinkFindMany.mockResolvedValue([
      { projectId: "p-1" },
      { projectId: "p-secret" },
    ]);

    await setWebhookProjects("wh-1", []);

    expect(mockLinkCreate.mock.calls[0][0].data).toEqual([
      { webhookId: "wh-1", projectId: "p-secret" },
    ]);
  });

  it("answers with an error for a webhook that's gone", async () => {
    mockWebhookFindUnique.mockResolvedValue(null);
    expect(await setWebhookProjects("wh-1", ["p-1"])).toHaveProperty("error");
    expect(mockRequirePermission).not.toHaveBeenCalled();
  });
});

describe("setWebhookEnabled()", () => {
  beforeEach(reset);

  it("does nothing when the webhook no longer exists", async () => {
    mockWebhookFindUnique.mockResolvedValue(null);
    await setWebhookEnabled("wh-1", false);
    expect(mockRequirePermission).not.toHaveBeenCalled();
    expect(mockWebhookUpdate).not.toHaveBeenCalled();
  });

  it("requires webhook.manage on the webhook's workspace, then updates it", async () => {
    await setWebhookEnabled("wh-1", false);
    expect(mockRequirePermission).toHaveBeenCalledWith("webhook.manage", {
      workspaceId: WORKSPACE_ID,
    });
    expect(mockWebhookUpdate).toHaveBeenCalledWith({
      where: { id: "wh-1" },
      data: { enabled: false },
    });
  });
});

describe("deleteWebhook()", () => {
  beforeEach(reset);

  it("does nothing when the webhook no longer exists", async () => {
    mockWebhookFindUnique.mockResolvedValue(null);
    await deleteWebhook("wh-1");
    expect(mockRequirePermission).not.toHaveBeenCalled();
    expect(mockWebhookDelete).not.toHaveBeenCalled();
  });

  it("requires webhook.manage on the webhook's workspace, then deletes it", async () => {
    await deleteWebhook("wh-1");
    expect(mockRequirePermission).toHaveBeenCalledWith("webhook.manage", {
      workspaceId: WORKSPACE_ID,
    });
    expect(mockWebhookDelete).toHaveBeenCalledWith({ where: { id: "wh-1" } });
  });
});
