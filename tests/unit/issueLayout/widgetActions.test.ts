import { beforeEach, expect, it, mock } from "bun:test";

let signedIn = true;
let allowed = true;
const queries: { where: Record<string, unknown> }[] = [];

// The same three modules `actions.test.ts` mocks, so both can share a process.
mock.module("@/lib/db", () => ({
  db: {
    issue: {
      findUnique: async () => ({
        id: "i1",
        projectId: "p1",
        labels: [],
        assigneeId: null,
        reporterId: "me",
      }),
      findMany: async (args: { where: Record<string, unknown> }) => {
        queries.push(args);
        return [{ id: "i2", key: 2, title: "Other", status: "todo" }];
      },
      count: async (args: { where: Record<string, unknown> }) => {
        queries.push(args);
        return 3;
      },
    },
    status: { findMany: async () => [{ id: "in_progress" }] },
  },
}));
mock.module("@/lib/session", () => ({
  getSession: async () => (signedIn ? { userId: "me" } : null),
}));
mock.module("@/lib/permissions", () => ({ can: async () => allowed }));

const { loadIssueWidgetList, loadIssueWidgetNumber } = await import(
  "@/features/issues/issue-widget-actions"
);

beforeEach(() => {
  signedIn = true;
  allowed = true;
  queries.length = 0;
});

it("answers nothing without a session or access to the project", async () => {
  signedIn = false;
  expect(await loadIssueWidgetNumber("i1", "open")).toBeNull();
  signedIn = true;
  allowed = false;
  expect(await loadIssueWidgetList("i1", "project")).toBeNull();
  expect(queries).toHaveLength(0);
});

it("stays within the issue's project and leaves the issue itself out", async () => {
  expect(await loadIssueWidgetList("i1", "reporter")).toMatchObject({
    total: 3,
  });
  expect(queries[0].where).toMatchObject({
    projectId: "p1",
    reporterId: "me",
    closedAt: null,
    id: { not: "i1" },
  });
  queries.length = 0;
  await loadIssueWidgetNumber("i1", "started");
  expect(queries[0].where).toMatchObject({
    projectId: "p1",
    status: { in: ["in_progress"] },
  });
});

it("finds nothing alike without a label, and refuses unknown questions", async () => {
  expect(await loadIssueWidgetList("i1", "labels")).toEqual({
    rows: [],
    total: 0,
  });
  expect(await loadIssueWidgetList("i1", "everything" as "project")).toBeNull();
  expect(await loadIssueWidgetNumber("i1", "secrets" as "open")).toBeNull();
});
