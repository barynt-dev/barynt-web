import { beforeEach, expect, it, mock } from "bun:test";
import {
  DEFAULT_COMPACT_ISSUE_LAYOUT,
  DEFAULT_ISSUE_LAYOUT,
  type IssueLayout,
  updateIssueWidget,
} from "@/features/issues/widgets/model/issue-layout";

/** The settings table, by key. */
const rows = new Map<string, unknown>();
let allowed = true;

mock.module("@/lib/db", () => ({
  db: {
    project: { findUnique: async () => ({ workspaceId: "w1" }) },
    issueLayoutSetting: {
      findMany: async ({ where }: { where: { key: { in: string[] } } }) =>
        where.key.in.flatMap((key) =>
          rows.has(key) ? [{ key, layout: rows.get(key) }] : [],
        ),
      findUnique: async ({ where }: { where: { key: string } }) =>
        rows.has(where.key) ? { key: where.key } : null,
      upsert: async ({
        where,
        create,
      }: {
        where: { key: string };
        create: { layout: unknown };
      }) => rows.set(where.key, create.layout),
      deleteMany: async ({ where }: { where: { key: string } }) =>
        rows.delete(where.key),
    },
  },
}));
mock.module("@/lib/session", () => ({
  getSession: async () => ({ userId: "me" }),
}));
mock.module("@/lib/permissions", () => ({
  can: async (_user: string, permission: string) =>
    permission === "project.view" || allowed,
}));

const { loadIssueLayout, saveIssueLayout } = await import(
  "@/features/issues/widgets/issue-layout-actions"
);

const PERSONAL = JSON.stringify(["personal", "p1", "me"]);
const PROJECT = JSON.stringify(["project", "p1"]);
/** A layout to tell from the standard one. */
const own = updateIssueWidget(DEFAULT_ISSUE_LAYOUT, "status", {
  accent: "red",
});
const accentOf = (layout?: IssueLayout) =>
  layout?.fields.find(({ field }) => field === "status")?.accent;

beforeEach(() => {
  rows.clear();
  allowed = true;
});

it("keeps a personal layout to its owner", async () => {
  await saveIssueLayout("p1", "personal", own, "wide");
  expect([...rows.keys()]).toEqual([PERSONAL]);
});

it("shows a new project default to the person who saved it", async () => {
  await saveIssueLayout("p1", "personal", DEFAULT_ISSUE_LAYOUT, "wide");
  const result = await saveIssueLayout("p1", "project", own, "wide");
  // Their own layout no longer stands in front of the default.
  expect([...rows.keys()]).toEqual([PROJECT]);
  expect(accentOf(result?.layouts.wide)).toBe("red");
  expect(accentOf((await loadIssueLayout("p1"))?.layouts.wide)).toBe("red");
});

it("refuses a project default without the permission", async () => {
  await saveIssueLayout("p1", "personal", own, "wide");
  allowed = false;
  expect(await saveIssueLayout("p1", "project", own, "wide")).toBeNull();
  expect([...rows.keys()]).toEqual([PERSONAL]);
});

it("keeps the view when a project default outranks the workspace one", async () => {
  await saveIssueLayout("p1", "project", DEFAULT_ISSUE_LAYOUT, "wide");
  const result = await saveIssueLayout("p1", "workspace", own, "wide");
  expect(accentOf(result?.layouts.wide)).toBe("red");
});

it("keeps the two versions apart", async () => {
  // Saving the wide one leaves the compact one as it was.
  const first = await saveIssueLayout("p1", "personal", own, "wide");
  expect(accentOf(first?.layouts.wide)).toBe("red");
  expect(first?.layouts.compact).toBe(DEFAULT_COMPACT_ISSUE_LAYOUT);

  const result = await saveIssueLayout(
    "p1",
    "personal",
    DEFAULT_ISSUE_LAYOUT,
    "compact",
  );
  expect(accentOf(result?.layouts.compact)).toBeUndefined();
  expect(accentOf(result?.layouts.wide)).toBe("red");
});

it("sets a default for one version without touching the other", async () => {
  await saveIssueLayout("p1", "personal", own, "wide");
  await saveIssueLayout("p1", "personal", own, "compact");
  await saveIssueLayout("p1", "project", DEFAULT_ISSUE_LAYOUT, "compact");
  expect([...rows.keys()].sort()).toEqual(
    [PERSONAL, JSON.stringify(["project", "p1", "compact"])].sort(),
  );
});

it("starts with the standard wide and compact layouts", async () => {
  const result = await loadIssueLayout("p1");
  expect(result?.layouts.wide).toBe(DEFAULT_ISSUE_LAYOUT);
  expect(result?.layouts.compact).toBe(DEFAULT_COMPACT_ISSUE_LAYOUT);
});

it("refuses an unknown version", async () => {
  expect(await saveIssueLayout("p1", "personal", own, "tv")).toBeNull();
});
