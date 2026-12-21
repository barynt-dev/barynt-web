import { beforeEach, describe, expect, it, mock } from "bun:test";

// ── Mocks ─────────────────────────────────────────────────────────────────────

const mockIssueFindUnique = mock();
const mockIssueUpdate = mock();
const mockUserFindUnique = mock();
const mockAuditCreate = mock();
const mockStatusFindMany = mock();
const mockPriorityFindMany = mock();
const mockIssueTypeFindMany = mock();
const mockLabelFindMany = mock();
const mockLayoutFindMany = mock();
const mockCommentFindMany = mock();
const mockCustomFieldFindMany = mock();
const mockFieldValueFindMany = mock();
const mockUserFindMany = mock();

mock.module("@/lib/db", () => ({
  db: {
    issue: { findUnique: mockIssueFindUnique, update: mockIssueUpdate },
    user: { findUnique: mockUserFindUnique, findMany: mockUserFindMany },
    auditLog: { create: mockAuditCreate },
    status: { findMany: mockStatusFindMany },
    priority: { findMany: mockPriorityFindMany },
    issueType: { findMany: mockIssueTypeFindMany },
    label: { findMany: mockLabelFindMany },
    issueLayoutSetting: { findMany: mockLayoutFindMany },
    comment: { findMany: mockCommentFindMany },
    customField: { findMany: mockCustomFieldFindMany },
    issueFieldValue: { findMany: mockFieldValueFindMany },
  },
}));

class PermissionError extends Error {}

const mockRequirePermission = mock(async () => ACTOR);
const mockCan = mock(async () => true);

mock.module("@/lib/permissions", () => ({
  can: mockCan,
  requirePermission: mockRequirePermission,
  requirePermissionOr: mock(async () => ACTOR),
  hasPermission: mock(async () => true),
  currentUserId: mock(async () => ACTOR),
  accessFor: mock(),
  PermissionError,
}));

mock.module("next/cache", () => ({ revalidatePath: mock() }));

const mockNotify = mock();
mock.module("@/lib/notify", () => ({ notify: mockNotify }));

import {
  disableIssueShare,
  enableIssueShare,
  shareIssueByEmail,
  shareIssueWithMember,
} from "@/features/issues/data/actions";
import {
  getIssueByShareToken,
  resolvePublicLink,
} from "@/features/issues/data/shared-issue";
import { isEmptyDoc } from "@/lib/richtext";

const ACTOR = "u-actor";
const ID = "i1";
const TOKEN = "share-token-abc";

function baseIssue(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    key: 1,
    projectId: "p1",
    reporterId: "u-reporter",
    assigneeId: null,
    status: "todo",
    priority: 2,
    type: "task",
    labels: [],
    closedAt: null,
    title: "Ein Titel",
    description: { type: "doc", content: [] },
    shareToken: null,
    project: { workspaceId: "ws1", prefix: "MOB" },
    ...overrides,
  };
}

function reset() {
  for (const m of [
    mockIssueFindUnique,
    mockIssueUpdate,
    mockUserFindUnique,
    mockAuditCreate,
    mockStatusFindMany,
    mockPriorityFindMany,
    mockIssueTypeFindMany,
    mockLabelFindMany,
    mockLayoutFindMany,
    mockCommentFindMany,
    mockCustomFieldFindMany,
    mockFieldValueFindMany,
    mockUserFindMany,
    mockRequirePermission,
    mockCan,
    mockNotify,
  ]) {
    m.mockReset();
  }

  mockRequirePermission.mockImplementation(async () => ACTOR);
  mockCan.mockResolvedValue(true);
  mockIssueFindUnique.mockResolvedValue(baseIssue());
  mockIssueUpdate.mockResolvedValue({});
  mockAuditCreate.mockResolvedValue({});
  mockStatusFindMany.mockResolvedValue([]);
  mockPriorityFindMany.mockResolvedValue([]);
  mockIssueTypeFindMany.mockResolvedValue([]);
  mockLabelFindMany.mockResolvedValue([]);
  mockLayoutFindMany.mockResolvedValue([]);
  mockCommentFindMany.mockResolvedValue([]);
  mockCustomFieldFindMany.mockResolvedValue([]);
  mockFieldValueFindMany.mockResolvedValue([]);
  mockUserFindMany.mockResolvedValue([]);
  mockNotify.mockResolvedValue(undefined);
}

describe("enableIssueShare()", () => {
  beforeEach(reset);

  it("requires issue.share.manage in the project", async () => {
    mockRequirePermission.mockImplementation(() => {
      throw new PermissionError("issue.share.manage");
    });
    await expect(enableIssueShare(ID)).rejects.toThrow(PermissionError);
    expect(mockIssueUpdate).not.toHaveBeenCalled();
  });

  it("checks in the context of the project", async () => {
    await enableIssueShare(ID);
    expect(mockRequirePermission).toHaveBeenCalledWith("issue.share.manage", {
      projectId: "p1",
    });
  });

  it("sets a new token and returns the URL", async () => {
    const result = await enableIssueShare(ID);

    expect(result.ok).toBe(true);
    expect(result.url).toContain("/share/");
    expect(mockIssueUpdate).toHaveBeenCalledWith({
      where: {
        id: ID,
        projectId: "p1",
        archivedAt: null,
        project: {
          visibility: "public",
          archivedAt: null,
          workspace: { suspended: false },
        },
      },
      data: {
        shareToken: expect.any(String),
        shareTokenCreatedAt: expect.any(Date),
        shareTokenCreatedById: ACTOR,
        shareTokenExpiresAt: expect.any(Date),
      },
    });
  });

  it("logs the activation", async () => {
    await enableIssueShare(ID);
    expect(mockAuditCreate).toHaveBeenCalledTimes(1);
    expect(mockAuditCreate.mock.calls[0][0].data.action).toBe("issue.shared");
  });
});

describe("disableIssueShare()", () => {
  beforeEach(reset);

  it("requires issue.share.manage in the project", async () => {
    mockRequirePermission.mockImplementation(() => {
      throw new PermissionError("issue.share.manage");
    });
    await expect(disableIssueShare(ID)).rejects.toThrow(PermissionError);
    expect(mockIssueUpdate).not.toHaveBeenCalled();
  });

  it("deletes the token and its metadata", async () => {
    const result = await disableIssueShare(ID);

    expect(result).toEqual({ ok: true });
    expect(mockIssueUpdate).toHaveBeenCalledWith({
      where: { id: ID },
      data: {
        shareToken: null,
        shareTokenCreatedAt: null,
        shareTokenExpiresAt: null,
        shareTokenCreatedById: null,
      },
    });
  });

  it("logs the revocation", async () => {
    await disableIssueShare(ID);
    expect(mockAuditCreate.mock.calls[0][0].data.action).toBe(
      "issue.share.revoked",
    );
  });
});

describe("shareIssueWithMember()", () => {
  beforeEach(reset);

  it("requires issue.share.manage in the project", async () => {
    mockRequirePermission.mockImplementation(() => {
      throw new PermissionError("issue.share.manage");
    });
    await expect(shareIssueWithMember(ID, "u-target")).rejects.toThrow(
      PermissionError,
    );
    expect(mockNotify).not.toHaveBeenCalled();
  });

  it("does not notify somebody who cannot view the project", async () => {
    mockCan.mockResolvedValue(false);
    expect(await shareIssueWithMember(ID, "u-target")).toEqual({
      error: "recipient-no-access",
    });
    expect(mockCan).toHaveBeenCalledWith("u-target", "project.view", {
      projectId: "p1",
    });
    expect(mockNotify).not.toHaveBeenCalled();
  });

  it("notifies the selected person with the issueShared event", async () => {
    await shareIssueWithMember(ID, "u-target", "Schau mal rein");

    expect(mockNotify).toHaveBeenCalledWith({
      userId: "u-target",
      type: "issueShared",
      actorId: ACTOR,
      workspaceId: "ws1",
      projectId: "p1",
      issueId: ID,
      text: "Schau mal rein",
    });
  });

  it("text stays empty without a message", async () => {
    await shareIssueWithMember(ID, "u-target");
    expect(mockNotify).toHaveBeenCalledWith(
      expect.objectContaining({ text: "" }),
    );
  });
});

describe("shareIssueByEmail()", () => {
  beforeEach(reset);

  it("requires issue.share.manage in the project", async () => {
    mockRequirePermission.mockImplementation(() => {
      throw new PermissionError("issue.share.manage");
    });
    await expect(shareIssueByEmail(ID, "mara@example.com")).rejects.toThrow(
      PermissionError,
    );
    expect(mockIssueUpdate).not.toHaveBeenCalled();
  });

  it("rejects an invalid email address", async () => {
    const result = await shareIssueByEmail(ID, "not-an-email");
    expect(result).toEqual({ error: expect.any(String) });
    expect(mockIssueUpdate).not.toHaveBeenCalled();
  });

  it("leaves sharing off until the public link is explicitly enabled", async () => {
    expect(await shareIssueByEmail(ID, "mara@example.com")).toEqual({
      error: "public-link-off",
    });
    expect(mockIssueUpdate).not.toHaveBeenCalled();
    expect(mockAuditCreate).not.toHaveBeenCalled();
  });

  it("doesn't create a new token when one without an expiry date is already active", async () => {
    mockIssueFindUnique.mockResolvedValue(
      baseIssue({ shareToken: "existing-token" }),
    );

    const result = await shareIssueByEmail(ID, "mara@example.com");

    expect(result).toEqual({
      ok: true,
      url: expect.stringContaining("existing-token"),
    });
    expect(mockIssueUpdate).not.toHaveBeenCalled();
    expect(mockAuditCreate).not.toHaveBeenCalled();
  });

  it("doesn't create a new token when the active one hasn't expired yet", async () => {
    mockIssueFindUnique.mockResolvedValue(
      baseIssue({
        shareToken: "existing-token",
        shareTokenExpiresAt: new Date(Date.now() + 60_000),
      }),
    );

    const result = await shareIssueByEmail(ID, "mara@example.com");

    expect(result).toEqual({
      ok: true,
      url: expect.stringContaining("existing-token"),
    });
    expect(mockIssueUpdate).not.toHaveBeenCalled();
  });

  it("keeps an expired link disabled", async () => {
    mockIssueFindUnique.mockResolvedValue(
      baseIssue({
        shareToken: "expired-token",
        shareTokenExpiresAt: new Date(Date.now() - 60_000),
      }),
    );

    expect(await shareIssueByEmail(ID, "mara@example.com")).toEqual({
      error: "public-link-off",
    });
    expect(mockIssueUpdate).not.toHaveBeenCalled();
  });
});

describe("resolvePublicLink()", () => {
  beforeEach(reset);
  const now = new Date("2026-12-19T12:00:00Z");
  it.each([
    ["invalid", null],
    ["blocked", { shareTokenExpiresAt: new Date("2027-01-01") }],
    ["expired", { shareTokenExpiresAt: now }],
    ["expired", { shareTokenExpiresAt: new Date("2026-12-01") }],
  ] as const)(
    "returns only the %s state when access is denied",
    async (reason, link) => {
      mockIssueFindUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(link);
      expect(await resolvePublicLink(TOKEN, now)).toEqual({
        issue: null,
        reason,
      });
      expect(mockIssueFindUnique.mock.calls[1][0]).toEqual({
        where: { shareToken: TOKEN },
        select: { shareTokenExpiresAt: true },
      });
    },
  );
});

describe("getIssueByShareToken()", () => {
  beforeEach(reset);

  it("returns null for an unknown token", async () => {
    mockIssueFindUnique.mockResolvedValue(null);
    expect(await getIssueByShareToken(TOKEN)).toBeNull();
    expect(mockIssueFindUnique.mock.calls[0][0].where).toEqual({
      shareToken: TOKEN,
      archivedAt: null,
      project: {
        visibility: "public",
        archivedAt: null,
        workspace: { suspended: false },
      },
    });
  });

  it("returns null for an empty token", async () => {
    expect(await getIssueByShareToken("")).toBeNull();
    expect(mockIssueFindUnique).not.toHaveBeenCalled();
  });

  function shareableIssue(overrides: Partial<Record<string, unknown>> = {}) {
    return {
      id: "i42",
      projectId: "p1",
      key: 42,
      title: "Öffentliches Issue",
      description: { type: "doc", content: [] },
      status: "todo",
      priority: 2,
      type: "task",
      labels: ["l-a"],
      created: new Date("2026-01-01"),
      updated: new Date("2026-01-05"),
      dueDate: new Date("2026-02-01"),
      storyPoints: 5,
      estimateHours: 16,
      estimateUnit: "days",
      shareTokenCreatedAt: new Date("2026-01-04"),
      shareTokenExpiresAt: null,
      assignee: {
        firstName: "Priya",
        lastName: "Nair",
        color: "#e05252",
        image: null,
      },
      reporter: {
        firstName: "Tomas",
        lastName: "Køhler",
        color: "#3b7bd5",
        image: null,
      },
      sharedBy: {
        firstName: "Jonas",
        lastName: "Reuter",
        color: "#a274d9",
        image: null,
      },
      project: {
        name: "Mobile",
        prefix: "MOB",
        workspaceId: "ws1",
        hiddenDetailFields: [],
        workspace: { name: "Nimbus" },
      },
      ...overrides,
    };
  }

  const COMMENT = {
    id: "c1",
    body: { type: "doc", content: [] },
    created: new Date("2026-01-01"),
    author: {
      firstName: "Ada",
      lastName: "Lovelace",
      color: "#5ab98a",
      image: null,
    },
  };

  /** The project's shared layout: these widgets, each with its config. */
  function projectLayout(
    fields: { field: string; config?: Record<string, unknown> }[],
  ) {
    mockLayoutFindMany.mockResolvedValue([
      {
        key: JSON.stringify(["project", "p1"]),
        layout: {
          fields: fields.map((f) => ({ region: "main", ...f })),
        },
      },
    ]);
  }

  it("returns a minimal projection without access-control fields", async () => {
    mockIssueFindUnique.mockResolvedValue(shareableIssue());
    mockCommentFindMany.mockResolvedValue([COMMENT]);
    projectLayout([
      { field: "title" },
      { field: "description" },
      { field: "comments" },
      { field: "assignee" },
      { field: "status" },
      { field: "creator" },
      { field: "labels", config: { public: true } },
    ]);
    mockStatusFindMany.mockResolvedValue([
      {
        id: "st-row-1",
        key: "todo",
        name: "Offen",
        short: "TODO",
        color: "#8a9099",
        position: 0,
        category: "unstarted",
        hiddenIn: [],
      },
    ]);
    mockLabelFindMany.mockResolvedValue([
      { id: "l-a", name: "Backend", color: "#6e63e6" },
    ]);

    const result = await getIssueByShareToken(TOKEN);

    expect(result).not.toBeNull();
    expect(result?.identifier).toBe("MOB-42");
    expect(result?.title).toBe("Öffentliches Issue");
    expect(result?.workspaceName).toBe("Nimbus");
    expect(result?.projectName).toBe("Mobile");
    expect(result?.status).toEqual({
      key: "todo",
      name: "Offen",
      color: "#8a9099",
      // No own icon: the one for its category (BARY-281).
      icon: "lucide:list-todo",
    });
    expect(result?.labels).toEqual([
      { id: "l-a", name: "Backend", color: "#6e63e6" },
    ]);
    expect(result?.assignee).toMatchObject({ firstName: "Priya" });
    expect(result?.reporter).toMatchObject({ firstName: "Tomas" });
    expect(result?.sharedBy).toMatchObject({ firstName: "Jonas" });
    expect(result?.comments[0]).toMatchObject({
      id: "c1",
      author: { firstName: "Ada", lastName: "Lovelace" },
    });
    // No editing or access-control fields in the public projection.
    expect(result).not.toHaveProperty("access");
  });

  it("returns null for an expired token", async () => {
    mockIssueFindUnique.mockResolvedValue(
      shareableIssue({ shareTokenExpiresAt: new Date("2020-01-01") }),
    );
    mockStatusFindMany.mockResolvedValue([]);
    mockLabelFindMany.mockResolvedValue([]);

    expect(
      await getIssueByShareToken(TOKEN, new Date("2026-01-01")),
    ).toBeNull();
  });

  it("stays valid without an assignee", async () => {
    mockIssueFindUnique.mockResolvedValue(shareableIssue({ assignee: null }));
    mockStatusFindMany.mockResolvedValue([]);
    mockLabelFindMany.mockResolvedValue([]);

    const result = await getIssueByShareToken(TOKEN);
    expect(result?.assignee).toBeNull();
  });
  it("shows by default what the widgets' switches leave on", async () => {
    mockIssueFindUnique.mockResolvedValue(shareableIssue());
    mockCommentFindMany.mockResolvedValue([COMMENT]);

    // No shared layout → the standard one: labels and planning stay off.
    const result = await getIssueByShareToken(TOKEN);
    expect(result?.shown).toMatchObject({
      title: true,
      description: true,
      assignee: true,
      status: true,
      type: true,
      priority: true,
      project: true,
      creator: true,
      created: true,
      updated: true,
      comments: true,
      labels: false,
    });
    expect(result?.comments).toHaveLength(1);
    expect(result?.labels).toEqual([]);
    expect(mockLabelFindMany).not.toHaveBeenCalled();
    expect(result?.planning).toEqual({});
    expect(result?.customFields).toEqual([]);
  });

  it("leaves out — and never loads — what a switch turned off", async () => {
    mockIssueFindUnique.mockResolvedValue(shareableIssue());
    projectLayout([
      { field: "title" },
      { field: "description", config: { public: false } },
      { field: "comments", config: { public: false } },
      { field: "assignee", config: { public: false } },
      { field: "status" },
    ]);

    const result = await getIssueByShareToken(TOKEN);
    expect(result?.shown.description).toBe(false);
    expect(isEmptyDoc(result?.description)).toBe(true);
    expect(result?.shown.comments).toBe(false);
    expect(result?.comments).toEqual([]);
    expect(mockCommentFindMany).not.toHaveBeenCalled();
    expect(result?.assignee).toBeNull();
    // Not in the layout at all → not on the page.
    expect(result?.shown.priority).toBe(false);
  });

  it("prefers the project's layout over the workspace's", async () => {
    mockIssueFindUnique.mockResolvedValue(shareableIssue());
    mockLayoutFindMany.mockResolvedValue([
      {
        key: JSON.stringify(["workspace", "ws1"]),
        layout: { fields: [{ field: "title", region: "main" }] },
      },
      {
        key: JSON.stringify(["project", "p1"]),
        layout: {
          fields: [
            { field: "title", region: "main" },
            { field: "status", region: "main" },
          ],
        },
      },
    ]);

    const result = await getIssueByShareToken(TOKEN);
    expect(result?.shown.status).toBe(true);
  });

  it("keeps a field off that the project turned off", async () => {
    mockIssueFindUnique.mockResolvedValue(
      shareableIssue({
        project: {
          name: "Mobile",
          prefix: "MOB",
          workspaceId: "ws1",
          hiddenDetailFields: ["priority", "storyPoints", "status"],
          workspace: { name: "Nimbus" },
        },
      }),
    );
    projectLayout([
      { field: "status" },
      { field: "priority" },
      { field: "storyPoints", config: { public: true } },
    ]);

    const result = await getIssueByShareToken(TOKEN);
    expect(result?.shown.priority).toBe(false);
    expect(result?.priority).toBeNull();
    expect(result?.planning).toEqual({});
    // Status can't be turned off in a project — a stored key is ignored.
    expect(result?.shown.status).toBe(true);
  });

  it("adds planning fields switched on", async () => {
    mockIssueFindUnique.mockResolvedValue(shareableIssue());
    projectLayout([
      { field: "dueDate", config: { public: true } },
      { field: "estimateHours", config: { public: true } },
    ]);

    const result = await getIssueByShareToken(TOKEN);
    expect(result?.planning).toEqual({
      dueDate: new Date("2026-02-01"),
      estimate: { hours: 16, unit: "days" },
    });
  });

  it("adds custom fields switched on, a choice by its label", async () => {
    mockIssueFindUnique.mockResolvedValue(shareableIssue());
    projectLayout([
      { field: "cf:f-env", config: { public: true } },
      { field: "cf:f-secret" },
    ]);
    mockCustomFieldFindMany.mockResolvedValue([
      {
        id: "f-env",
        name: "Environment",
        icon: null,
        type: "SELECT",
        options: [{ id: "o-prod", label: "Production", color: "#e05252" }],
        dateMode: "DATE",
        numberMode: "FREE",
        numberDecimals: null,
        numberUnit: null,
      },
    ]);
    mockFieldValueFindMany.mockResolvedValue([
      { fieldId: "f-env", value: "o-prod", title: null },
    ]);

    const result = await getIssueByShareToken(TOKEN);
    // Only the switched-on field is asked for.
    expect(mockCustomFieldFindMany.mock.calls[0][0].where.id).toEqual({
      in: ["f-env"],
    });
    expect(result?.customFields).toEqual([
      expect.objectContaining({
        id: "f-env",
        name: "Environment",
        choices: [{ label: "Production", color: "#e05252" }],
      }),
    ]);
  });
});
