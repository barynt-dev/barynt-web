import { afterAll, beforeEach, describe, expect, it, mock } from "bun:test";
import { createHmac } from "node:crypto";

// Own process (`scripts/run-tests.ts`): mocks `@/lib/permissions` and
// `@/lib/audit` differently from `actions.test.ts` next door.

// ── Mocks ─────────────────────────────────────────────────────────────────────

const mockWebhookFindMany = mock();
const mockWebhookUpdate = mock();
const mockProjectCount = mock();
const mockAuditFindFirst = mock();

mock.module("@/lib/db", () => ({
  db: {
    webhook: { findMany: mockWebhookFindMany, update: mockWebhookUpdate },
    project: { count: mockProjectCount },
    auditLog: { findFirst: mockAuditFindFirst },
  },
}));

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
import { auditWebhookReach, reachOf } from "@/lib/webhooks/reach";

const OWNER = "u-owner";
const MANAGER = "u-manager";
const PUBLIC = "p-public";
const PRIVATE = "p-private";

const HOOK = {
  id: "wh-1",
  url: "https://example.com/hook",
  secret: "shh",
  createdById: OWNER,
};
const MANAGER_HOOK = {
  id: "wh-2",
  url: "https://example.com/manager",
  secret: "psst",
  createdById: MANAGER,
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
    mockAuditFindFirst,
    mockCanEnter,
    mockAccessible,
    mockRecordAudit,
  ])
    m.mockReset();
  mockWebhookFindMany.mockResolvedValue([HOOK]);
  mockWebhookUpdate.mockResolvedValue({});
  mockProjectCount.mockResolvedValue(2);
  mockAuditFindFirst.mockResolvedValue(null);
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
      select: { id: true, url: true, secret: true, createdById: true },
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

  // ── BARY-249: only what the creator can read ───────────────────────────────

  it("withholds an event from a project the creator can't see", async () => {
    mockWebhookFindMany.mockResolvedValue([HOOK, MANAGER_HOOK]);

    await deliverWebhookEvent("ws-1", "issue.created", event(PRIVATE));

    expect(Object.keys(delivered())).toEqual([HOOK.url]);
  });

  it("delivers to both when the creator can see the project", async () => {
    mockWebhookFindMany.mockResolvedValue([HOOK, MANAGER_HOOK]);

    await deliverWebhookEvent("ws-1", "issue.created", event(PUBLIC));

    expect(Object.keys(delivered()).sort()).toEqual(
      [HOOK.url, MANAGER_HOOK.url].sort(),
    );
  });

  it("delivers nothing once the creator has left the workspace", async () => {
    mockWebhookFindMany.mockResolvedValue([{ ...HOOK, createdById: "u-gone" }]);

    await deliverWebhookEvent("ws-1", "view.created", event(null));

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("delivers a workspace-wide event to anyone still in the workspace", async () => {
    mockWebhookFindMany.mockResolvedValue([MANAGER_HOOK]);

    await deliverWebhookEvent("ws-1", "view.created", event(null));

    expect(Object.keys(delivered())).toEqual([MANAGER_HOOK.url]);
  });

  it("builds the payload per webhook, with its creator's eyes", async () => {
    mockWebhookFindMany.mockResolvedValue([HOOK, MANAGER_HOOK]);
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
      [MANAGER_HOOK.url]: { parentVisible: false },
    });
  });

  it("sends nothing when the built payload is gone", async () => {
    await deliverWebhookEvent("ws-1", "issue.updated", {
      projectId: PUBLIC,
      payload: { build: async () => null },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("notes a withheld webhook in the audit log once", async () => {
    mockWebhookFindMany.mockResolvedValue([MANAGER_HOOK]);

    await deliverWebhookEvent("ws-1", "issue.created", event(PRIVATE));

    expect(mockRecordAudit).toHaveBeenCalledTimes(1);
    expect(mockRecordAudit.mock.calls[0][0]).toMatchObject({
      action: "webhook.restricted",
      target: { type: "webhook", id: MANAGER_HOOK.id },
      workspaceId: "ws-1",
      meta: { reach: "some", hiddenProjects: 1, createdById: MANAGER },
    });

    mockAuditFindFirst.mockResolvedValue({ id: "a-1" });
    await deliverWebhookEvent("ws-1", "issue.created", event(PRIVATE));
    expect(mockRecordAudit).toHaveBeenCalledTimes(1);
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

describe("reachOf()", () => {
  beforeEach(reset);

  it("is all, some or none by what the creator can see", async () => {
    expect(await reachOf({ workspaceId: "ws-1", createdById: OWNER })).toEqual({
      kind: "all",
    });
    expect(
      await reachOf({ workspaceId: "ws-1", createdById: MANAGER }),
    ).toEqual({ kind: "some", hidden: 1 });
    expect(
      await reachOf({ workspaceId: "ws-1", createdById: "u-gone" }),
    ).toEqual({ kind: "none" });
  });
});

describe("auditWebhookReach()", () => {
  beforeEach(reset);

  const rows = [
    { ...HOOK, workspaceId: "ws-1", enabled: true },
    { ...MANAGER_HOOK, workspaceId: "ws-1", enabled: true },
  ];

  it("lists only the webhooks that deliver less", async () => {
    mockWebhookFindMany.mockResolvedValue(rows);

    const report = await auditWebhookReach({ record: false });

    expect(report.map((r) => r.hook.id)).toEqual([MANAGER_HOOK.id]);
    expect(report[0].reach).toEqual({ kind: "some", hidden: 1 });
    expect(mockRecordAudit).not.toHaveBeenCalled();
  });

  it("notes them in the audit log with record", async () => {
    mockWebhookFindMany.mockResolvedValue(rows);

    await auditWebhookReach({ record: true });

    expect(mockRecordAudit).toHaveBeenCalledTimes(1);
  });
});

afterAll(() => {
  global.fetch = originalFetch;
});
