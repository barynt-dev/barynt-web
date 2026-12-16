import { afterAll, beforeEach, describe, expect, it, mock } from "bun:test";
import { createHmac } from "node:crypto";

// Own process (`scripts/run-tests.ts`): mocks `@/lib/permissions` and
// `@/lib/audit` differently from `actions.test.ts` next door. Covers
// delivery (`lib/webhooks/deliver.ts`) and the project scope
// (`lib/webhooks/scope.ts`, BARY-265).

// ── Mocks ─────────────────────────────────────────────────────────────────────

const mockWebhookFindMany = mock();
const mockWebhookUpdate = mock();
const mockProjectCount = mock();
const mockProjectFindMany = mock();
const mockWebhookUpdateMany = mock();
const mockLinkDelete = mock();
const mockLinkCreate = mock();

const mockDb: Record<string, unknown> = {
  webhook: {
    findMany: mockWebhookFindMany,
    update: mockWebhookUpdate,
    updateMany: mockWebhookUpdateMany,
  },
  webhookProject: { deleteMany: mockLinkDelete, createMany: mockLinkCreate },
  project: { count: mockProjectCount, findMany: mockProjectFindMany },
  // An array, or a callback that gets the same client (no isolation —
  // the conditional claim is what's checked here).
  $transaction: (arg: unknown) =>
    typeof arg === "function"
      ? (arg as (tx: unknown) => Promise<unknown>)(mockDb)
      : Promise.all(arg as Promise<unknown>[]),
};
mock.module("@/lib/db", () => ({ db: mockDb }));

const mockCanEnter = mock();
const mockAccessible = mock();
mock.module("@/lib/permissions", () => ({
  canEnterWorkspace: mockCanEnter,
  accessibleProjectIds: mockAccessible,
}));

const mockRecordAudit = mock();
mock.module("@/lib/audit", () => ({ recordAudit: mockRecordAudit }));

import {
  deliverWebhookEvent,
  errorText,
  signPayload,
} from "@/lib/webhooks/deliver";
import {
  inScope,
  migrateLegacyScopes,
  resolvePick,
} from "@/lib/webhooks/scope";

const OWNER = "u-owner";
const MANAGER = "u-manager";
const PUBLIC = "p-public";
const PRIVATE = "p-private";

/** Every project, picked by the owner (BARY-265). */
const HOOK = {
  id: "wh-1",
  url: "https://example.com/hook",
  secret: "shh",
  createdById: OWNER,
  allProjects: true,
  legacyScope: false,
  projects: [] as { projectId: string }[],
};
/** Only the public project, picked by the manager. */
const PICKED_HOOK = {
  id: "wh-2",
  url: "https://example.com/picked",
  secret: "psst",
  createdById: MANAGER,
  allProjects: false,
  legacyScope: false,
  projects: [{ projectId: PUBLIC }],
};
/** From before BARY-265: still goes by the manager's rights. */
const LEGACY_HOOK = {
  ...PICKED_HOOK,
  id: "wh-3",
  url: "https://example.com/legacy",
  legacyScope: true,
  projects: [],
};

/** Who sees what: the owner every project, the manager the public one. */
const SEES: Record<string, string[]> = {
  [OWNER]: [PUBLIC, PRIVATE],
  [MANAGER]: [PUBLIC],
};

let fetchMock: ReturnType<typeof mock>;
const originalFetch = global.fetch;

function reset() {
  for (const m of [
    mockWebhookFindMany,
    mockWebhookUpdate,
    mockProjectCount,
    mockProjectFindMany,
    mockWebhookUpdateMany,
    mockLinkDelete,
    mockLinkCreate,
    mockCanEnter,
    mockAccessible,
    mockRecordAudit,
  ])
    m.mockReset();
  mockWebhookFindMany.mockResolvedValue([HOOK]);
  mockWebhookUpdate.mockResolvedValue({});
  mockProjectCount.mockResolvedValue(2);
  mockProjectFindMany.mockResolvedValue([{ id: PUBLIC }, { id: PRIVATE }]);
  mockWebhookUpdateMany.mockResolvedValue({ count: 1 });
  mockLinkDelete.mockResolvedValue({});
  mockLinkCreate.mockResolvedValue({});
  mockCanEnter.mockImplementation(async (userId: string) => userId in SEES);
  mockAccessible.mockImplementation(
    async (userId: string) => new Set(SEES[userId] ?? []),
  );
  mockRecordAudit.mockResolvedValue(undefined);
  fetchMock = mock(async () => new Response(null, { status: 200 }));
  global.fetch = fetchMock as unknown as typeof fetch;
}

/** The URLs that got a POST, and what each carried. */
function delivered(): Record<string, unknown> {
  return Object.fromEntries(
    fetchMock.mock.calls.map(([url, init]) => [
      url,
      JSON.parse((init as RequestInit).body as string).data,
    ]),
  );
}

const event = (projectId: string | null, data: unknown = { id: "i-1" }) => ({
  projectId,
  payload: { data },
});

describe("signPayload()", () => {
  it("matches a manually computed HMAC-SHA256 over timestamp.payload", () => {
    const sig = signPayload("shh", "1000", '{"a":1}');
    const expected = createHmac("sha256", "shh")
      .update('1000.{"a":1}')
      .digest("hex");
    expect(sig).toBe(expected);
  });

  it("has no sha256= prefix — bare hex, unlike GitHub's convention", () => {
    const sig = signPayload("shh", "1000", "{}");
    expect(sig).not.toContain("sha256=");
    expect(/^[0-9a-f]+$/.test(sig)).toBe(true);
  });
});

describe("deliverWebhookEvent()", () => {
  beforeEach(reset);

  it("does nothing when no webhook is subscribed to the event", async () => {
    mockWebhookFindMany.mockResolvedValue([]);
    await deliverWebhookEvent("ws-1", "issue.created", event(PUBLIC));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mockWebhookUpdate).not.toHaveBeenCalled();
  });

  it("looks up only enabled webhooks subscribed to this event", async () => {
    mockWebhookFindMany.mockResolvedValue([]);
    await deliverWebhookEvent("ws-1", "comment.created", event(PUBLIC));
    expect(mockWebhookFindMany).toHaveBeenCalledWith({
      where: {
        workspaceId: "ws-1",
        enabled: true,
        events: { has: "comment.created" },
      },
      select: {
        id: true,
        url: true,
        secret: true,
        createdById: true,
        allProjects: true,
        legacyScope: true,
        projects: { select: { projectId: true } },
      },
    });
  });

  it("POSTs a signed payload and records the status on success", async () => {
    fetchMock.mockImplementation(async (url: string, init: RequestInit) => {
      expect(url).toBe(HOOK.url);
      // A redirect is reported, never followed to another address.
      expect(init.redirect).toBe("manual");
      const body = init.body as string;
      const headers = init.headers as Record<string, string>;
      const timestamp = headers["x-barynt-timestamp"];
      const expectedSig = createHmac("sha256", HOOK.secret)
        .update(`${timestamp}.${body}`)
        .digest("hex");
      expect(headers["x-barynt-signature"]).toBe(expectedSig);
      const parsed = JSON.parse(body);
      expect(parsed.event).toBe("issue.created");
      expect(parsed.data).toEqual({ id: "i-1" });
      return new Response(null, { status: 200 });
    });

    await deliverWebhookEvent("ws-1", "issue.created", event(PUBLIC));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(mockWebhookUpdate).toHaveBeenCalledWith({
      where: { id: "wh-1" },
      data: {
        lastDeliveryAt: expect.any(Date),
        lastDeliveryStatus: 200,
        lastDeliveryError: null,
      },
    });
  });

  it("records the error and never throws when the request fails", async () => {
    fetchMock.mockImplementation(() => {
      throw new Error("ECONNREFUSED");
    });

    await expect(
      deliverWebhookEvent("ws-1", "issue.created", event(PUBLIC)),
    ).resolves.toBeUndefined();

    expect(mockWebhookUpdate).toHaveBeenCalledWith({
      where: { id: "wh-1" },
      data: {
        lastDeliveryAt: expect.any(Date),
        lastDeliveryStatus: null,
        lastDeliveryError: "ECONNREFUSED",
      },
    });
  });

  // ── BARY-265: the picked projects ──────────────────────────────────────────

  it("delivers to a webhook only the events of its projects", async () => {
    mockWebhookFindMany.mockResolvedValue([HOOK, PICKED_HOOK]);

    await deliverWebhookEvent("ws-1", "issue.created", event(PRIVATE));
    expect(Object.keys(delivered())).toEqual([HOOK.url]);

    fetchMock.mockClear();
    await deliverWebhookEvent("ws-1", "issue.created", event(PUBLIC));
    expect(Object.keys(delivered()).sort()).toEqual(
      [HOOK.url, PICKED_HOOK.url].sort(),
    );
  });

  it("keeps delivering after the person who set it up has left", async () => {
    mockWebhookFindMany.mockResolvedValue([
      { ...PICKED_HOOK, createdById: "u-gone" },
    ]);

    await deliverWebhookEvent("ws-1", "issue.created", event(PUBLIC));

    expect(Object.keys(delivered())).toEqual([PICKED_HOOK.url]);
    expect(mockCanEnter).not.toHaveBeenCalled();
  });

  it("delivers a workspace-wide event to every webhook", async () => {
    mockWebhookFindMany.mockResolvedValue([{ ...PICKED_HOOK, projects: [] }]);

    await deliverWebhookEvent("ws-1", "view.created", event(null));

    expect(Object.keys(delivered())).toEqual([PICKED_HOOK.url]);
  });

  it("builds the payload per webhook, for its own projects", async () => {
    mockWebhookFindMany.mockResolvedValue([HOOK, PICKED_HOOK]);
    const build = mock(async (canView: (id: string) => Promise<boolean>) => ({
      parentVisible: await canView(PRIVATE),
    }));

    await deliverWebhookEvent("ws-1", "issue.updated", {
      projectId: PUBLIC,
      payload: { build },
    });

    expect(build).toHaveBeenCalledTimes(2);
    expect(delivered()).toEqual({
      [HOOK.url]: { parentVisible: true },
      [PICKED_HOOK.url]: { parentVisible: false },
    });
  });

  it("sends nothing when the built payload is gone", async () => {
    await deliverWebhookEvent("ws-1", "issue.updated", {
      projectId: PUBLIC,
      payload: { build: async () => null },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  // ── Not yet moved: the creator's rights (BARY-249) ─────────────────────────

  it("goes by its creator's rights while it's a legacy webhook", async () => {
    mockWebhookFindMany.mockResolvedValue([LEGACY_HOOK]);

    await deliverWebhookEvent("ws-1", "issue.created", event(PRIVATE));
    expect(fetchMock).not.toHaveBeenCalled();

    await deliverWebhookEvent("ws-1", "issue.created", event(PUBLIC));
    expect(Object.keys(delivered())).toEqual([LEGACY_HOOK.url]);
  });

  it("delivers nothing from a legacy webhook whose creator has left", async () => {
    mockWebhookFindMany.mockResolvedValue([
      { ...LEGACY_HOOK, createdById: "u-gone" },
    ]);

    await deliverWebhookEvent("ws-1", "view.created", event(null));

    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("deliverWebhookEvent() — other workspaces", () => {
  beforeEach(reset);

  it("never lets “all projects” reach into another workspace", async () => {
    const seen: Record<string, boolean> = {};
    await deliverWebhookEvent("ws-1", "issue.updated", {
      projectId: PUBLIC,
      payload: {
        build: async (canView) => {
          seen.own = await canView(PRIVATE);
          seen.foreign = await canView("p-other-workspace");
          return { id: "i-1" };
        },
      },
    });
    expect(seen).toEqual({ own: true, foreign: false });
  });
});

describe("errorText()", () => {
  it("adds the cause's code that fetch keeps to itself", () => {
    const err = new TypeError("fetch failed", {
      cause: Object.assign(new Error("connect ECONNREFUSED"), {
        code: "ECONNREFUSED",
      }),
    });
    expect(errorText(err)).toBe("fetch failed (ECONNREFUSED)");
  });

  it("falls back to the cause's message, then the error's own", () => {
    expect(
      errorText(new Error("fetch failed", { cause: new Error("bad cert") })),
    ).toBe("fetch failed (bad cert)");
    expect(errorText(new Error("The operation was aborted"))).toBe(
      "The operation was aborted",
    );
    expect(errorText("nope")).toBe("Unknown error");
  });
});

describe("inScope()", () => {
  it("lets workspace-wide events through, and every project for all", () => {
    const picked = { all: false as const, projects: new Set([PUBLIC]) };
    expect(inScope(picked, null)).toBe(true);
    expect(inScope(picked, PUBLIC)).toBe(true);
    expect(inScope(picked, PRIVATE)).toBe(false);
    expect(inScope({ all: true }, PRIVATE)).toBe(true);
  });
});

describe("resolvePick()", () => {
  const owner = { visible: new Set([PUBLIC, PRIVATE]), mayPickAll: true };
  const manager = { visible: new Set([PUBLIC]), mayPickAll: false };

  it("gives all projects only to someone who sees every one", () => {
    expect(resolvePick("all", owner)).toEqual({
      allProjects: true,
      projectIds: [],
    });
    expect(resolvePick("all", manager)).toHaveProperty("error");
  });

  it("refuses a project its author can't see", () => {
    expect(resolvePick([PRIVATE], manager)).toHaveProperty("error");
    expect(resolvePick([PUBLIC, PUBLIC], manager)).toEqual({
      allProjects: false,
      projectIds: [PUBLIC],
    });
  });

  it("needs at least one project", () => {
    expect(resolvePick([], manager)).toHaveProperty("error");
  });

  it("keeps picked projects the author can't see", () => {
    expect(resolvePick([PUBLIC], manager, [PRIVATE, PUBLIC])).toEqual({
      allProjects: false,
      projectIds: [PUBLIC, PRIVATE],
    });
    // Only the hidden one stays: the author took theirs off.
    expect(resolvePick([], manager, [PRIVATE])).toEqual({
      allProjects: false,
      projectIds: [PRIVATE],
    });
  });
});

describe("migrateLegacyScopes()", () => {
  beforeEach(reset);

  const legacy = (id: string, createdById: string) => ({
    id,
    url: `https://example.com/${id}`,
    workspaceId: "ws-1",
    createdById,
  });

  it("moves each legacy webhook to what its creator sees today", async () => {
    mockWebhookFindMany.mockResolvedValue([
      legacy("wh-owner", OWNER),
      legacy("wh-manager", MANAGER),
      legacy("wh-gone", "u-gone"),
    ]);

    const report = await migrateLegacyScopes();

    expect(report.map((r) => [r.hook.id, r.outcome, r.hidden])).toEqual([
      ["wh-owner", "all", 0],
      ["wh-manager", "some", 1],
      ["wh-gone", "off", 0],
    ]);
    const updates = Object.fromEntries(
      mockWebhookUpdateMany.mock.calls.map(([arg]) => {
        // Claimed only while still legacy.
        expect(arg.where.legacyScope).toBe(true);
        return [arg.where.id, arg.data];
      }),
    );
    expect(updates["wh-owner"]).toEqual({
      legacyScope: false,
      allProjects: true,
    });
    expect(updates["wh-manager"]).toEqual({
      legacyScope: false,
      allProjects: false,
    });
    expect(updates["wh-gone"]).toEqual({
      legacyScope: false,
      allProjects: false,
      enabled: false,
    });
    expect(mockLinkCreate).toHaveBeenCalledTimes(1);
    expect(mockLinkCreate.mock.calls[0][0].data).toEqual([
      { webhookId: "wh-manager", projectId: PUBLIC },
    ]);
  });

  it("notes the ones that lost something in the audit log", async () => {
    mockWebhookFindMany.mockResolvedValue([
      legacy("wh-owner", OWNER),
      legacy("wh-manager", MANAGER),
      legacy("wh-gone", "u-gone"),
    ]);

    await migrateLegacyScopes();

    expect(
      mockRecordAudit.mock.calls.map(([arg]) => [arg.action, arg.target.id]),
    ).toEqual([
      ["webhook.restricted", "wh-manager"],
      ["webhook.disabled", "wh-gone"],
    ]);
  });

  it("leaves a webhook alone that someone moved in the meantime", async () => {
    mockWebhookFindMany.mockResolvedValue([legacy("wh-manager", MANAGER)]);
    mockWebhookUpdateMany.mockResolvedValue({ count: 0 });

    expect(await migrateLegacyScopes()).toEqual([]);
    expect(mockLinkDelete).not.toHaveBeenCalled();
    expect(mockLinkCreate).not.toHaveBeenCalled();
    expect(mockRecordAudit).not.toHaveBeenCalled();
  });

  it("looks only at legacy webhooks", async () => {
    mockWebhookFindMany.mockResolvedValue([]);
    expect(await migrateLegacyScopes()).toEqual([]);
    expect(mockWebhookFindMany.mock.calls[0][0].where).toEqual({
      legacyScope: true,
    });
  });
});

afterAll(() => {
  global.fetch = originalFetch;
});
