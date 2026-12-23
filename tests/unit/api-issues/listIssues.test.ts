import { beforeEach, describe, expect, it, mock } from "bun:test";

const findMany = mock();

mock.module("@/lib/db", () => ({
  db: {
    issue: { findMany },
    project: { findUnique: async () => ({ workspaceId: "ws-1" }) },
  },
}));
mock.module("@/lib/permissions", () => ({
  can: async () => true,
  accessFor: async () => ({}),
  accessibleProjectIds: async () => [],
  canEnterWorkspace: async () => true,
}));
mock.module("@/features/custom-fields/api", () => ({
  apiFieldValues: () => ({}),
  fieldFiltersWhere: async () => [{ cf: "customer=Acme" }],
  toApiCustomField: (f: unknown) => f,
}));
mock.module("@/features/issues/data/queries", () => ({
  filterContext: async () => ({ userId: "u-1" }),
  getUserWorkspaces: async () => [],
}));
mock.module("@/features/issues/filters/filter-where", () => ({
  toIssueWhere: async () => ({
    AND: [{ priority: { gte: 3 } }],
    OR: [{ type: "bug" }],
  }),
}));

const { listIssuesForUser } = await import("@/features/api-v1/queries");

beforeEach(() => {
  findMany.mockReset();
  findMany.mockResolvedValue([]);
});

describe("listIssuesForUser (BARY-321)", () => {
  it("keeps the filter tree next to custom fields and text search", async () => {
    await listIssuesForUser("u-1", "p-1", {
      filter: { op: "and", rules: [] } as never,
      fieldFilters: { customer: "Acme" },
      q: "login",
      status: "todo",
      take: 25,
    });

    const { where } = findMany.mock.calls[0][0];
    expect(Object.keys(where)).toEqual(["AND"]);
    expect(where.AND).toContainEqual({ projectId: "p-1" });
    expect(where.AND).toContainEqual({
      AND: [{ priority: { gte: 3 } }],
      OR: [{ type: "bug" }],
    });
    expect(where.AND).toContainEqual({ cf: "customer=Acme" });
    expect(where.AND).toContainEqual({ status: "todo" });
    expect(where.AND).toContainEqual({
      OR: [
        { title: { contains: "login", mode: "insensitive" } },
        { descriptionText: { contains: "login", mode: "insensitive" } },
      ],
    });
  });

  it("pages from the decoded issue id", async () => {
    await listIssuesForUser("u-1", "p-1", { cursor: "issue-9", take: 2 });

    expect(findMany.mock.calls[0][0]).toMatchObject({
      cursor: { id: "issue-9" },
      skip: 1,
      take: 3,
    });
  });
});
