import { beforeEach, expect, it, mock } from "bun:test";
import { todayAsDueDate } from "@/features/issues/fields/due-date";

let signedIn = true;
let allowed = true;
const queries: { where: Record<string, unknown> }[] = [];
const statusQueries: { where: Record<string, unknown> }[] = [];
let ownLabels: string[] = [];
let found: { id: string; key: number; labels: string[] }[] = [
  { id: "i2", key: 2, labels: [] },
];

// The same three modules `actions.test.ts` mocks, so both can share a process.
mock.module("@/lib/db", () => ({
  db: {
    issue: {
      findUnique: async () => ({
        id: "i1",
        projectId: "p1",
        labels: ownLabels,
        assigneeId: null,
        reporterId: "me",
        type: "bug",
        priority: 2,
        status: "todo",
        project: { workspaceId: "ws1" },
      }),
      findMany: async (args: { where: Record<string, unknown> }) => {
        queries.push(args);
        return found.map((row) => ({
          ...row,
          title: "Other",
          status: "todo",
          assigneeId: null,
        }));
      },
      count: async (args: { where: Record<string, unknown> }) => {
        queries.push(args);
        return 3;
      },
    },
    status: {
      findMany: async (args: { where: Record<string, unknown> }) => {
        statusQueries.push(args);
        return [{ id: "in_progress" }];
      },
    },
  },
}));
mock.module("@/lib/session", () => ({
  getSession: async () => (signedIn ? { userId: "me" } : null),
}));
mock.module("@/lib/permissions", () => ({ can: async () => allowed }));
// The account's zone, far east of UTC: its "today" is often a day ahead.
const ZONE = "Pacific/Kiritimati";
const realIntlServer = await import("next-intl/server");
mock.module("next-intl/server", () => ({
  ...realIntlServer,
  getTimeZone: async () => ZONE,
}));

const { loadIssueWidgetList, loadIssueWidgetNumber } = await import(
  "@/features/issues/widgets/issue-widget-actions"
);

beforeEach(() => {
  signedIn = true;
  allowed = true;
  queries.length = 0;
  statusQueries.length = 0;
  ownLabels = [];
  found = [{ id: "i2", key: 2, labels: [] }];
});

it("answers nothing without a session or access to the project", async () => {
  signedIn = false;
  expect(await loadIssueWidgetNumber("i1", "open")).toBeNull();
  signedIn = true;
  allowed = false;
  expect(await loadIssueWidgetList("i1", { sources: ["project"] })).toBeNull();
  expect(queries).toHaveLength(0);
});

it("stays within the issue's project and leaves the issue itself out", async () => {
  expect(
    await loadIssueWidgetList("i1", { sources: ["reporter"] }),
  ).toMatchObject({ total: 3 });
  expect(queries[0].where).toMatchObject({
    projectId: "p1",
    AND: [{ reporterId: "me" }],
    closedAt: null,
    id: { not: "i1" },
  });
  queries.length = 0;
  await loadIssueWidgetNumber("i1", "started");
  expect(queries[0].where).toMatchObject({
    projectId: "p1",
    status: { in: ["in_progress"] },
  });
  // Only the started statuses of the issue's own workspace are looked up.
  expect(statusQueries[0].where).toEqual({
    category: "started",
    workspaces: { some: { workspaceId: "ws1" } },
  });
});

it("finds nothing alike without a label, and refuses unknown questions", async () => {
  expect(await loadIssueWidgetList("i1", { sources: ["labels"] })).toEqual({
    rows: [],
    total: 0,
    missing: "labels",
  });
  expect(
    await loadIssueWidgetList("i1", { sources: ["everything" as "project"] }),
  ).toBeNull();
  expect(await loadIssueWidgetNumber("i1", "secrets" as "open")).toBeNull();
});

it("shares all that is chosen, the most alike first, done ones on request", async () => {
  ownLabels = ["bug", "ui", "api"];
  found = [
    { id: "i2", key: 2, labels: ["bug"] },
    { id: "i3", key: 3, labels: ["bug", "ui", "x"] },
    { id: "i4", key: 4, labels: ["api", "ui"] },
  ];
  const list = await loadIssueWidgetList("i1", {
    sources: ["labels", "type", "priority"],
    size: 3,
    withClosed: true,
  });
  expect(queries[0].where).toMatchObject({
    AND: [
      { labels: { hasSome: ["bug", "ui", "api"] } },
      { type: "bug" },
      { priority: 2 },
    ],
  });
  expect(queries[0].where).not.toHaveProperty("closedAt");
  expect(list?.rows.map((row) => [row.key, row.shared])).toEqual([
    [3, ["bug", "ui"]],
    [4, ["api", "ui"]],
    [2, ["bug"]],
  ]);
  // "The project's latest" stands alone: nothing else is matched.
  queries.length = 0;
  await loadIssueWidgetList("i1", { sources: ["project", "type"] });
  expect(queries[0].where).toMatchObject({ AND: [] });
});

it("counts each number by its own rule, always within the project", async () => {
  const where = async (metric: string) => {
    queries.length = 0;
    await loadIssueWidgetNumber("i1", metric as "open");
    return queries[0].where;
  };
  const base = { projectId: "p1", archivedAt: null };

  expect(await where("open")).toEqual({ ...base, closedAt: null });
  expect(await where("unassigned")).toEqual({
    ...base,
    closedAt: null,
    assigneeId: null,
  });

  const overdue = (await where("overdue")) as {
    dueDate: { lt: Date };
    closedAt: null;
  };
  expect(overdue.closedAt).toBeNull();
  // From the start of the account's today (BARY-322): a due date of today
  // isn't overdue yet.
  expect(overdue.dueDate.lt.getTime()).toBe(todayAsDueDate(new Date(), ZONE));

  const week = (await where("closedWeek")) as { closedAt: { gte: Date } };
  const ago = Date.now() - week.closedAt.gte.getTime();
  expect(ago).toBeGreaterThanOrEqual(7 * 86_400_000);
  expect(ago).toBeLessThan(7 * 86_400_000 + 60_000);
});
