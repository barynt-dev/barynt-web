import { beforeEach, describe, expect, it, mock } from "bun:test";

// ── Mocks ─────────────────────────────────────────────────────────────────────

const mockWebhookCreate = mock();
const mockWebhookFindUnique = mock();
const mockWebhookUpdate = mock();
const mockWebhookDelete = mock();
const mockProjectFindMany = mock();
const mockLinkDelete = mock();
const mockLinkCreate = mock();
const mockAuditCreate = mock();
const mockWebhookCount = mock();
const mockLinkFindMany = mock();

const mockDb: Record<string, unknown> = {
  webhook: {
    create: mockWebhookCreate,
    findUnique: mockWebhookFindUnique,
    // The workspace actions look a webhook up with `ownerId: null`, so a
    // personal one is out of their reach (BARY-266).
    findFirst: mockWebhookFindUnique,
    count: mockWebhookCount,
    update: mockWebhookUpdate,
    delete: mockWebhookDelete,
  },
  webhookProject: {
    deleteMany: mockLinkDelete,
    createMany: mockLinkCreate,
    findMany: mockLinkFindMany,
  },
  project: { findMany: mockProjectFindMany },
  // The real `recordAudit` runs — `@/lib/audit` isn't mocked, so the
  // other files in this process keep the real one too.
  auditLog: { create: mockAuditCreate },
  user: { findUnique: async () => null },
  $executeRaw: async () => 1,
  $transaction: (arg: unknown) =>
    typeof arg === "function"
      ? (arg as (tx: unknown) => Promise<unknown>)(mockDb)
      : Promise.all(arg as Promise<unknown>[]),
};
mock.module("node:dns/promises", () => ({
  lookup: async (host: string) => {
    if (host === "missing.example.com") throw new Error("ENOTFOUND");
    const addresses = [{ address: "1.1.1.1", family: 4 }];
    if (host === "mixed.example.com")
      addresses.push({ address: "10.0.0.2", family: 4 });
    return addresses;
  },
}));

mock.module("@/lib/db", () => ({ db: mockDb }));

const mockRequirePermission = mock();
const mockAccessible = mock();
const mockCurrentUserId = mock();
mock.module("@/lib/permissions", () => ({
  requirePermission: mockRequirePermission,
  accessibleProjectIds: mockAccessible,
  canEnterWorkspace: async () => true,
  currentUserId: mockCurrentUserId,
  PermissionError: class PermissionError extends Error {},
}));

mock.module("next/cache", () => ({ revalidatePath: mock() }));

import {
  createWebhook,
  deleteWebhook,
  setWebhookEnabled,
  setWebhookProjects,
} from "@/features/webhooks/actions";
import {
  createPersonalWebhook,
  deletePersonalWebhook,
  setPersonalWebhookEnabled,
  setPersonalWebhookOnlyMine,
  setPersonalWebhookSuspended,
} from "@/features/webhooks/personal-actions";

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
    mockCurrentUserId,
    mockAuditCreate,
    mockWebhookCount,
    mockLinkFindMany,
  ]) {
    m.mockReset();
  }
  mockLinkFindMany.mockResolvedValue([]);
  mockRequirePermission.mockResolvedValue(ME);
  mockCurrentUserId.mockResolvedValue(ME);
  mockAuditCreate.mockResolvedValue({});
  mockWebhookCount.mockResolvedValue(0);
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

  it.each(["https://127.0.0.1/", "https://[::1]/", "http://1.1.1.1/"])(
    "rejects unsafe workspace destination %s",
    async (url) => {
      const result = await createWebhook(WORKSPACE_ID, {
        url,
        events: ["issue.created"],
        projects: "all",
      });
      expect("error" in result).toBe(true);
      expect(mockWebhookCreate).not.toHaveBeenCalled();
    },
  );

  it.each(["mixed.example.com", "missing.example.com"])(
    "rejects %s without revealing DNS details for either kind",
    async (host) => {
      const input = {
        url: `https://${host}/`,
        events: ["issue.created" as const],
      };
      const problem = {
        error: "The webhook destination is unavailable or not permitted.",
        urlProblem: "private" as const,
      };
      expect(
        await createWebhook(WORKSPACE_ID, { ...input, projects: "all" }),
      ).toEqual(problem);
      expect(
        await createPersonalWebhook(WORKSPACE_ID, {
          ...input,
          onlyMine: false,
        }),
      ).toEqual(problem);
      expect(mockWebhookCreate).not.toHaveBeenCalled();
    },
  );

  it("rejects an empty url", async () => {
    const result = await createWebhook(WORKSPACE_ID, {
      url: "  ",
      events: ["issue.created"],
      projects: "all",
    });
    expect(result).toEqual({ error: "URL is required.", urlProblem: "empty" });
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

// ── BARY-266: personal webhooks ──────────────────────────────────────────────

describe("workspace actions and personal webhooks", () => {
  beforeEach(reset);

  it("only ever look up workspace webhooks", async () => {
    await setWebhookEnabled("wh-1", false);
    await deleteWebhook("wh-1");
    await setWebhookProjects("wh-1", "all");
    for (const [arg] of mockWebhookFindUnique.mock.calls)
      expect(arg.where).toEqual({ id: "wh-1", ownerId: null });
  });
});

describe("createPersonalWebhook()", () => {
  beforeEach(() => {
    reset();
    mockWebhookCreate.mockResolvedValue({
      id: "wh-p",
      owner: { firstName: "Me", lastName: "Myself" },
    });
  });

  it("requires webhook.personal and makes the caller its owner", async () => {
    const result = await createPersonalWebhook(WORKSPACE_ID, {
      url: "https://example.com/mine",
      events: ["issue.updated"],
      onlyMine: true,
    });

    expect(mockRequirePermission).toHaveBeenCalledWith("webhook.personal", {
      workspaceId: WORKSPACE_ID,
    });
    expect(result).toMatchObject({ ok: true, id: "wh-p" });
    const { data } = mockWebhookCreate.mock.calls[0][0];
    expect(data).toMatchObject({
      workspaceId: WORKSPACE_ID,
      url: "https://example.com/mine",
      events: ["issue.updated"],
      createdById: ME,
      ownerId: ME,
      onlyMine: true,
    });
    expect(data.secret).toEqual(expect.any(String));
  });

  it("notes it in the audit log by its owner's name, not its address", async () => {
    await createPersonalWebhook(WORKSPACE_ID, {
      url: "https://secret.example.com/mine",
      events: ["issue.updated"],
      onlyMine: false,
    });
    const entry = mockAuditCreate.mock.calls[0][0].data;
    expect(entry).toMatchObject({
      action: "webhook.personal.created",
      targetType: "webhook",
      targetId: "wh-p",
      targetLabel: "Me Myself",
    });
    expect(JSON.stringify(entry)).not.toContain("secret.example.com");
  });

  it("validates like a workspace webhook", async () => {
    expect(
      await createPersonalWebhook(WORKSPACE_ID, {
        url: "ftp://example.com",
        events: ["issue.updated"],
        onlyMine: false,
      }),
    ).toEqual({
      error: "The URL must start with https://.",
      urlProblem: "protocol",
    });
    expect(
      await createPersonalWebhook(WORKSPACE_ID, {
        url: "https://example.com",
        events: [],
        onlyMine: false,
      }),
    ).toEqual({ error: "Select at least one event." });
    expect(mockWebhookCreate).not.toHaveBeenCalled();
  });

  it("refuses an address in a private network", async () => {
    for (const url of [
      "https://localhost:5432",
      "https://127.0.0.1/x",
      "https://169.254.169.254/latest/meta-data",
    ])
      expect(
        await createPersonalWebhook(WORKSPACE_ID, {
          url,
          events: ["issue.updated"],
          onlyMine: false,
        }),
      ).toEqual({
        error: "The webhook destination is unavailable or not permitted.",
        urlProblem: "private",
      });
    expect(mockWebhookCreate).not.toHaveBeenCalled();
  });

  it("allows it when the install says so", async () => {
    process.env.WEBHOOK_ALLOWED_ORIGINS = "https://localhost:5678";
    try {
      const result = await createPersonalWebhook(WORKSPACE_ID, {
        url: "https://localhost:5678/hook",
        events: ["issue.updated"],
        onlyMine: false,
      });
      expect(result).toMatchObject({ ok: true });
    } finally {
      delete process.env.WEBHOOK_ALLOWED_ORIGINS;
    }
  });

  it("stops at ten per person and workspace", async () => {
    mockWebhookCount.mockResolvedValue(10);
    expect(
      await createPersonalWebhook(WORKSPACE_ID, {
        url: "https://example.com",
        events: ["issue.updated"],
        onlyMine: false,
      }),
    ).toHaveProperty("error");
    expect(mockWebhookCreate).not.toHaveBeenCalled();
  });

  it("takes a lock before counting, so the limit holds under races", async () => {
    const calls: string[] = [];
    mockDb.$executeRaw = async () => {
      calls.push("lock");
      return 1;
    };
    mockWebhookCount.mockImplementation(async () => {
      calls.push("count");
      return 0;
    });
    await createPersonalWebhook(WORKSPACE_ID, {
      url: "https://example.com",
      events: ["issue.updated"],
      onlyMine: false,
    });
    mockDb.$executeRaw = async () => 1;
    expect(calls).toEqual(["lock", "count"]);
  });

  it('refuses an "only mine" that isn\'t a boolean', async () => {
    expect(
      await createPersonalWebhook(WORKSPACE_ID, {
        url: "https://example.com",
        events: ["issue.updated"],
        onlyMine: "no" as unknown as boolean,
      }),
    ).toHaveProperty("error");
    expect(mockWebhookCreate).not.toHaveBeenCalled();
  });

  it("refuses without webhook.personal", async () => {
    mockRequirePermission.mockRejectedValue(new Error("denied"));
    await expect(
      createPersonalWebhook(WORKSPACE_ID, {
        url: "https://example.com",
        events: ["issue.updated"],
        onlyMine: false,
      }),
    ).rejects.toThrow();
    expect(mockWebhookCreate).not.toHaveBeenCalled();
  });
});

describe("the owner's row actions", () => {
  const OWN = {
    workspaceId: WORKSPACE_ID,
    suspended: false,
    owner: { firstName: "Me", lastName: "Myself" },
  };

  beforeEach(() => {
    reset();
    mockWebhookFindUnique.mockResolvedValue(OWN);
  });

  it("reach only the caller's own webhook", async () => {
    await setPersonalWebhookOnlyMine("wh-p", true);
    expect(mockWebhookFindUnique.mock.calls[0][0].where).toEqual({
      id: "wh-p",
      ownerId: ME,
    });
    expect(mockWebhookUpdate).toHaveBeenCalledWith({
      where: { id: "wh-p" },
      data: { onlyMine: true },
    });
  });

  it("needs webhook.personal to widen the filter, not to narrow it", async () => {
    await setPersonalWebhookOnlyMine("wh-p", true);
    expect(mockRequirePermission).not.toHaveBeenCalled();

    mockRequirePermission.mockRejectedValue(new Error("denied"));
    await expect(setPersonalWebhookOnlyMine("wh-p", false)).rejects.toThrow();
    expect(mockWebhookUpdate).toHaveBeenCalledTimes(1);
  });

  it("refuse a filter that isn't a boolean before anything else", async () => {
    await expect(
      setPersonalWebhookOnlyMine("wh-p", "false" as unknown as boolean),
    ).rejects.toThrow();
    expect(mockWebhookFindUnique).not.toHaveBeenCalled();
    expect(mockWebhookUpdate).not.toHaveBeenCalled();
  });

  it("refuse someone else's webhook", async () => {
    mockWebhookFindUnique.mockResolvedValue(null);
    await expect(setPersonalWebhookEnabled("wh-x", false)).rejects.toThrow();
    await expect(deletePersonalWebhook("wh-x")).rejects.toThrow();
    expect(mockWebhookUpdate).not.toHaveBeenCalled();
    expect(mockWebhookDelete).not.toHaveBeenCalled();
  });

  it("won't turn a blocked webhook back on", async () => {
    mockWebhookFindUnique.mockResolvedValue({ ...OWN, suspended: true });
    await expect(setPersonalWebhookEnabled("wh-p", true)).rejects.toThrow();
    expect(mockWebhookUpdate).not.toHaveBeenCalled();
  });

  it("lets the owner delete it, blocked or not, without the permission", async () => {
    mockWebhookFindUnique.mockResolvedValue({ ...OWN, suspended: true });
    await deletePersonalWebhook("wh-p");
    expect(mockRequirePermission).not.toHaveBeenCalled();
    expect(mockWebhookDelete).toHaveBeenCalledWith({ where: { id: "wh-p" } });
  });
});

describe("setPersonalWebhookSuspended()", () => {
  beforeEach(() => {
    reset();
    mockWebhookFindUnique.mockResolvedValue({
      workspaceId: WORKSPACE_ID,
      owner: { firstName: "Ann", lastName: "Other" },
    });
  });

  it("needs webhook.manage and is logged", async () => {
    await setPersonalWebhookSuspended("wh-p", true);

    expect(mockWebhookFindUnique.mock.calls[0][0].where).toEqual({
      id: "wh-p",
      ownerId: { not: null },
    });
    expect(mockRequirePermission).toHaveBeenCalledWith("webhook.manage", {
      workspaceId: WORKSPACE_ID,
    });
    expect(mockWebhookUpdate).toHaveBeenCalledWith({
      where: { id: "wh-p" },
      data: { suspended: true },
    });
    expect(mockAuditCreate.mock.calls[0][0].data).toMatchObject({
      action: "webhook.suspended",
      targetType: "webhook",
      targetId: "wh-p",
      targetLabel: "Ann Other",
    });
  });

  it("logs freeing it as its own event", async () => {
    await setPersonalWebhookSuspended("wh-p", false);
    expect(mockAuditCreate.mock.calls[0][0].data.action).toBe(
      "webhook.unsuspended",
    );
  });
});
