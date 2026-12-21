import { beforeEach, describe, expect, it, mock } from "bun:test";

// The issue's More menu: clone, move to another project, archive.

const ACTOR = "u-actor";

const issueFindUnique = mock();
const issueCreate = mock();
const issueUpdate = mock();
const projectUpdate = mock();
const projectFindUnique = mock();
const labelFindMany = mock();
const issueFindMany = mock(async (_args?: unknown): Promise<unknown[]> => []);
const relationFindMany = mock(async (): Promise<unknown[]> => []);
const relationCreateMany = mock();
const watchDeleteMany = mock();
const watchUpsert = mock();
const fieldValueDeleteMany = mock();
const fieldValueFindMany = mock(
  async (_args: { where: { issueId: string } }): Promise<unknown[]> => [],
);
const fieldValueCreateMany = mock();
/** The workspace's types; `task` is offered everywhere unless a test hides it. */
const TYPES = [
  { key: "task", projectId: null, hiddenIn: [] as { projectId: string }[] },
  { key: "bug", projectId: null, hiddenIn: [] as { projectId: string }[] },
];
const issueTypeFindMany = mock(async () => TYPES);
const transaction = mock(async (ops: unknown[]) => Promise.all(ops));

mock.module("@/lib/db", () => ({
  db: {
    issue: {
      findUnique: issueFindUnique,
      create: issueCreate,
      update: issueUpdate,
      findMany: issueFindMany,
    },
    issueRelation: {
      findMany: relationFindMany,
      createMany: relationCreateMany,
    },
    issueWatch: { deleteMany: watchDeleteMany, upsert: watchUpsert },
    issueFieldValue: {
      deleteMany: fieldValueDeleteMany,
      findMany: fieldValueFindMany,
      createMany: fieldValueCreateMany,
    },
    $transaction: transaction,
    project: { update: projectUpdate, findUnique: projectFindUnique },
    label: { findMany: labelFindMany },
    status: {
      findMany: mock(async () => []),
      findUnique: mock(),
      findFirst: mock(async () => ({ id: "s" })),
    },
    issueType: {
      findMany: issueTypeFindMany,
      findFirst: mock(async () => ({ id: "t" })),
    },
    priority: {
      findMany: mock(async () => [
        { level: 0, projectId: null, hiddenIn: [] },
        { level: 2, projectId: null, hiddenIn: [] },
      ]),
      findFirst: mock(async () => ({ id: "pr" })),
    },
    issueStatusEvent: { create: mock() },
    auditLog: { create: mock() },
    user: { findUnique: mock(async () => null) },
  },
}));

const requirePermission = mock(async () => ACTOR);
const requirePermissionOr = mock(async () => ACTOR);
mock.module("@/lib/permissions", () => ({
  requirePermission,
  requirePermissionOr,
  currentUserId: mock(async () => ACTOR),
  hasPermission: mock(async () => true),
  can: mock(async () => true),
  PermissionError: class PermissionError extends Error {},
}));

mock.module("next/cache", () => ({ revalidatePath: mock() }));

import {
  cloneIssue,
  moveIssueToProject,
  setIssueArchived,
  setIssueWatching,
} from "@/features/issues/data/actions";

/** The issue as `issueContext` reads it. */
function issueRow(overrides: Record<string, unknown> = {}) {
  return {
    key: 7,
    projectId: "p1",
    reporterId: "u-reporter",
    assigneeId: null,
    status: "todo",
    priority: 2,
    type: "task",
    labels: ["l-shared", "l-old"],
    closedAt: null,
    dueDate: null,
    storyPoints: 3,
    estimateHours: null,
    estimateUnit: null,
    title: "Titel",
    description: { type: "doc", content: [] },
    shareToken: null,
    shareTokenExpiresAt: null,
    parentId: "i-parent",
    project: { workspaceId: "ws1", prefix: "WEB" },
    ...overrides,
  };
}

/** `issue.findMany`: the "same workspace?" check (`where.project`) finds
 *  every id but those in `foreign`; anything else answers `rest()`. */
function sameWorkspaceOnly(
  rest: () => { id: string }[],
  foreign: string[] = [],
) {
  return async (raw?: unknown) => {
    const args = raw as { where: { id?: { in: string[] }; project?: unknown } };
    return args.where.project
      ? (args.where.id?.in ?? [])
          .filter((id) => !foreign.includes(id))
          .map((id) => ({ id }))
      : rest();
  };
}

beforeEach(() => {
  for (const m of [
    issueFindUnique,
    issueCreate,
    issueUpdate,
    projectUpdate,
    projectFindUnique,
    labelFindMany,
    requirePermission,
    requirePermissionOr,
    issueFindMany,
    relationFindMany,
    relationCreateMany,
    watchDeleteMany,
    watchUpsert,
    fieldValueFindMany,
    fieldValueCreateMany,
    transaction,
  ])
    m.mockReset();
  issueFindMany.mockImplementation(sameWorkspaceOnly(() => []));
  fieldValueFindMany.mockResolvedValue([]);
  // Every label fits the project unless a test says otherwise.
  labelFindMany.mockImplementation(
    async (args: { where: { id: { in: string[] } } }) =>
      args.where.id.in.map((id) => ({ id })),
  );
  transaction.mockImplementation(async (ops: unknown[]) => Promise.all(ops));
  relationFindMany.mockResolvedValue([]);
  // The context first; the webhook's fresh read finds nothing to send.
  issueFindUnique.mockResolvedValueOnce(issueRow()).mockResolvedValue(null);
  requirePermission.mockResolvedValue(ACTOR);
  requirePermissionOr.mockResolvedValue(ACTOR);
});

describe("cloneIssue()", () => {
  it("creates a new issue in the same project with the next key", async () => {
    projectUpdate.mockResolvedValue({
      lastIssueKey: 12,
      workspaceId: "ws1",
      prefix: "WEB",
    });

    const result = await cloneIssue("i1", { title: "Kopie: Titel" });

    expect(result).toMatchObject({ ref: "WEB-12" });
    expect(requirePermission).toHaveBeenCalledWith("issue.create", {
      projectId: "p1",
    });
    const data = issueCreate.mock.calls[0][0].data;
    expect(data).toMatchObject({
      key: 12,
      title: "Kopie: Titel",
      projectId: "p1",
      parentId: "i-parent",
      labels: ["l-shared", "l-old"],
      storyPoints: 3,
      reporterId: ACTOR,
    });
    expect(data.id).not.toBe("i1");
  });

  it("falls back to the original title when none is given", async () => {
    projectUpdate.mockResolvedValue({
      lastIssueKey: 13,
      workspaceId: "ws1",
      prefix: "WEB",
    });
    await cloneIssue("i1", { title: "   " });
    expect(issueCreate.mock.calls[0][0].data.title).toBe("Titel");
  });
});

describe("moveIssueToProject()", () => {
  it("takes the target's next key and drops the old project's labels", async () => {
    projectFindUnique.mockResolvedValue({ workspaceId: "ws1" });
    labelFindMany.mockResolvedValue([{ id: "l-shared" }]);
    projectUpdate.mockResolvedValue({ lastIssueKey: 4, prefix: "MOB" });

    const result = await moveIssueToProject("i1", "p2");

    expect(result).toEqual({ ref: "MOB-4" });
    expect(requirePermission).toHaveBeenCalledWith("issue.create", {
      projectId: "p2",
    });
    expect(issueUpdate.mock.calls[0][0]).toMatchObject({
      where: { id: "i1" },
      data: {
        projectId: "p2",
        key: 4,
        labels: ["l-shared"],
        shareToken: null,
        shareTokenCreatedAt: null,
        shareTokenCreatedById: null,
        shareTokenExpiresAt: null,
      },
    });
    // Values of the old project's own fields don't travel along.
    expect(fieldValueDeleteMany.mock.calls[0][0]).toEqual({
      where: {
        issueId: "i1",
        field: { projectId: { not: null, notIn: ["p2"] } },
      },
    });
  });

  it("replaces a type the target project doesn't offer", async () => {
    projectFindUnique.mockResolvedValue({ workspaceId: "ws1" });
    projectUpdate.mockResolvedValue({ lastIssueKey: 4, prefix: "MOB" });
    issueTypeFindMany.mockImplementation(async () => [
      { ...TYPES[0], hiddenIn: [{ projectId: "p2" }] },
      TYPES[1],
    ]);

    await moveIssueToProject("i1", "p2");
    expect(issueUpdate.mock.calls[0][0].data.type).toBe("bug");
    // Priority 2 is offered there, so it isn't touched.
    expect(issueUpdate.mock.calls[0][0].data).not.toHaveProperty("priority");

    issueUpdate.mockReset();
    issueFindUnique.mockResolvedValueOnce(issueRow());
    await moveIssueToProject("i1", "p2", { type: "feature" });
    expect(issueUpdate.mock.calls[0][0].data.type).toBe("feature");
    issueTypeFindMany.mockImplementation(async () => TYPES);
  });

  it("refuses a project of another workspace", async () => {
    projectFindUnique.mockResolvedValue({ workspaceId: "ws-other" });

    const result = await moveIssueToProject("i1", "p2");

    expect(result).toHaveProperty("error");
    expect(projectUpdate).not.toHaveBeenCalled();
    expect(issueUpdate).not.toHaveBeenCalled();
  });

  it("leaves an issue in its own project alone", async () => {
    expect(await moveIssueToProject("i1", "p1")).toEqual({ ref: "WEB-7" });
    expect(issueUpdate).not.toHaveBeenCalled();
  });
});

describe("setIssueArchived()", () => {
  it("stamps and clears the archive date, with the edit permission", async () => {
    await setIssueArchived("i1", true);
    expect(requirePermissionOr).toHaveBeenCalled();
    expect(issueUpdate.mock.calls[0][0].data.archivedAt).toBeInstanceOf(Date);

    issueFindUnique.mockResolvedValueOnce(issueRow());
    await setIssueArchived("i1", false);
    expect(issueUpdate.mock.calls[1][0].data.archivedAt).toBeNull();
  });
});

describe("cloneIssue() options", () => {
  it("leaves the description and assignee out when asked", async () => {
    issueFindUnique.mockReset();
    issueFindUnique
      .mockResolvedValueOnce(
        issueRow({
          assigneeId: "u-other",
          description: {
            type: "doc",
            content: [
              { type: "paragraph", content: [{ type: "text", text: "Hi" }] },
            ],
          },
        }),
      )
      .mockResolvedValue(null);
    projectUpdate.mockResolvedValue({
      lastIssueKey: 20,
      workspaceId: "ws1",
      prefix: "WEB",
    });

    await cloneIssue("i1", {
      title: "Kopie",
      description: false,
      assignee: false,
    });

    const data = issueCreate.mock.calls[0][0].data;
    expect(data.assigneeId).toBeNull();
    expect(data.descriptionText).toBe("");
    // No one else assigned: no assign permission needed.
    expect(requirePermission).not.toHaveBeenCalledWith("issue.assign", {
      projectId: "p1",
    });
  });

  it("links no parent or related issue of another workspace", async () => {
    issueFindMany.mockImplementation(
      sameWorkspaceOnly(() => [], ["i-parent", "i-foreign"]),
    );
    relationFindMany.mockResolvedValue([
      { type: "BLOCKS", issueId: "i1", relatedId: "i-foreign" },
      { type: "RELATES_TO", issueId: "i-y", relatedId: "i1" },
    ]);
    projectUpdate.mockResolvedValue({
      lastIssueKey: 40,
      workspaceId: "ws1",
      prefix: "WEB",
    });

    await cloneIssue("i1", { title: "Kopie", relations: true });

    const copy = issueCreate.mock.calls[0][0].data;
    expect(copy.parentId).toBeNull();
    expect(relationCreateMany.mock.calls[0][0].data).toEqual([
      expect.objectContaining({ issueId: "i-y", relatedId: copy.id }),
    ]);
  });

  it("needs issue.create in a sub-issue's own project", async () => {
    issueFindUnique.mockReset();
    issueFindUnique
      .mockResolvedValueOnce(issueRow())
      .mockResolvedValueOnce(issueRow({ projectId: "p2", parentId: "i1" }))
      .mockResolvedValue(null);
    issueFindMany.mockImplementation(
      sameWorkspaceOnly(() => [{ id: "i-child" }]),
    );
    // The child's project is the second check, after the source's own.
    requirePermission
      .mockResolvedValueOnce(ACTOR)
      .mockRejectedValueOnce(new Error("denied"));

    await expect(
      cloneIssue("i1", { title: "Kopie", subIssues: true }),
    ).rejects.toThrow();
    expect(requirePermission).toHaveBeenLastCalledWith("issue.create", {
      projectId: "p2",
    });
    expect(issueCreate).not.toHaveBeenCalled();
  });

  it("copies sub-issues under the copy and its relations", async () => {
    issueFindUnique.mockReset();
    issueFindUnique
      .mockResolvedValueOnce(issueRow())
      .mockResolvedValueOnce(issueRow({ title: "Kind", parentId: "i1" }))
      .mockResolvedValue(null);
    issueFindMany.mockImplementation(
      sameWorkspaceOnly(() => [{ id: "i-child" }]),
    );
    relationFindMany.mockResolvedValue([
      { type: "BLOCKS", issueId: "i1", relatedId: "i-x" },
      { type: "RELATES_TO", issueId: "i-y", relatedId: "i1" },
    ]);
    projectUpdate
      .mockResolvedValueOnce({
        lastIssueKey: 30,
        workspaceId: "ws1",
        prefix: "WEB",
      })
      .mockResolvedValueOnce({
        lastIssueKey: 31,
        workspaceId: "ws1",
        prefix: "WEB",
      });

    const result = await cloneIssue("i1", {
      title: "Kopie",
      subIssues: true,
      relations: true,
    });

    expect(issueCreate).toHaveBeenCalledTimes(2);
    const copy = issueCreate.mock.calls[0][0].data;
    const child = issueCreate.mock.calls[1][0].data;
    expect(result).toMatchObject({ id: copy.id, ref: "WEB-30" });
    expect(child).toMatchObject({ title: "Kind", parentId: copy.id, key: 31 });
    const edges = relationCreateMany.mock.calls[0][0].data;
    expect(edges).toEqual([
      expect.objectContaining({
        type: "BLOCKS",
        issueId: copy.id,
        relatedId: "i-x",
      }),
      expect.objectContaining({
        type: "RELATES_TO",
        issueId: "i-y",
        relatedId: copy.id,
      }),
    ]);
  });
});

describe("cloneIssue() custom field values", () => {
  beforeEach(() => {
    projectUpdate.mockResolvedValue({
      lastIssueKey: 40,
      workspaceId: "ws1",
      prefix: "WEB",
    });
  });

  it("copies the values, a link's title included, with the issue in one transaction", async () => {
    fieldValueFindMany.mockResolvedValue([
      { fieldId: "f-text", value: "ACME", title: null },
      { fieldId: "f-link", value: "https://a.dev", title: "Docs" },
      { fieldId: "f-multi", value: ["o_a", "o_b"], title: null },
    ]);

    await cloneIssue("i1", { title: "Kopie" });

    expect(fieldValueFindMany.mock.calls[0][0]).toMatchObject({
      where: { issueId: "i1" },
    });
    const copyId = issueCreate.mock.calls[0][0].data.id;
    expect(fieldValueCreateMany.mock.calls[0][0].data).toEqual([
      { issueId: copyId, fieldId: "f-text", value: "ACME", title: null },
      {
        issueId: copyId,
        fieldId: "f-link",
        value: "https://a.dev",
        title: "Docs",
      },
      {
        issueId: copyId,
        fieldId: "f-multi",
        value: ["o_a", "o_b"],
        title: null,
      },
    ]);
    // Issue and values go into the same transaction.
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(transaction.mock.calls[0][0]).toHaveLength(2);
  });

  it("writes no values when the issue has none", async () => {
    await cloneIssue("i1", { title: "Kopie" });
    expect(fieldValueCreateMany).not.toHaveBeenCalled();
    expect(transaction.mock.calls[0][0]).toHaveLength(1);
  });

  it("gives each sub-issue copy the values of its own original", async () => {
    issueFindUnique.mockReset();
    issueFindUnique
      .mockResolvedValueOnce(issueRow())
      .mockResolvedValueOnce(issueRow({ title: "Kind", parentId: "i1" }))
      .mockResolvedValue(null);
    issueFindMany.mockResolvedValue([{ id: "i-child" }]);
    fieldValueFindMany.mockImplementation(
      async (args: { where: { issueId: string } }) => [
        { fieldId: "f1", value: `of ${args.where.issueId}`, title: null },
      ],
    );

    await cloneIssue("i1", { title: "Kopie", subIssues: true });

    const [copy, child] = issueCreate.mock.calls.map((c) => c[0].data.id);
    const written = fieldValueCreateMany.mock.calls.map((c) => c[0].data[0]);
    expect(written).toEqual([
      { issueId: copy, fieldId: "f1", value: "of i1", title: null },
      { issueId: child, fieldId: "f1", value: "of i-child", title: null },
    ]);
  });
});

describe("setIssueWatching()", () => {
  it("stores a watch for someone who isn't assignee or reporter", async () => {
    await setIssueWatching("i1", true);
    expect(watchUpsert.mock.calls[0][0]).toMatchObject({
      create: { issueId: "i1", userId: ACTOR, watching: true },
    });
  });

  it("stores an opt-out for the reporter, and drops it again", async () => {
    requirePermission.mockResolvedValue("u-reporter");
    await setIssueWatching("i1", false);
    expect(watchUpsert.mock.calls[0][0]).toMatchObject({
      create: { userId: "u-reporter", watching: false },
    });

    issueFindUnique.mockResolvedValueOnce(issueRow());
    await setIssueWatching("i1", true);
    expect(watchDeleteMany).toHaveBeenCalledWith({
      where: { issueId: "i1", userId: "u-reporter" },
    });
  });
});
