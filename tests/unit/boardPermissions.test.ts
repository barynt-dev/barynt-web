import { expect, it, mock } from "bun:test";

const update = mock(async () => ({}));
const fireWebhookEvent = mock();
const requirePermission = mock(async (key: string) => {
  if (key === "issue.assign") throw new Error(key);
  return "actor";
});
mock.module("@/lib/db", () => ({
  db: {
    issue: {
      findUnique: async () => ({
        projectId: "p",
        project: { workspaceId: "ws" },
        status: "todo",
        reporterId: "actor",
      }),
      update,
    },
  },
}));
mock.module("@/lib/permissions", () => ({
  requirePermission,
  requirePermissionOr: async () => "actor",
  currentUserId: async () => "actor",
}));
mock.module("@/lib/webhooks/deliver", () => ({ fireWebhookEvent }));
mock.module("next/cache", () => ({ revalidatePath: mock() }));

import { createIssue, reorderIssue } from "@/features/issues/data/actions";

it("emits one update even for rank-only board changes", async () => {
  await reorderIssue("i", "todo", 0);
  expect(update).toHaveBeenCalledWith({
    where: { id: "i" },
    data: { status: "todo", rank: 0 },
  });
  expect(fireWebhookEvent).toHaveBeenCalledTimes(1);
  expect(fireWebhookEvent).toHaveBeenCalledWith(
    "ws",
    "issue.updated",
    expect.objectContaining({ projectId: "p", issue: { issueId: "i" } }),
  );
});

it("requires assignment rights before allocating a key", async () => {
  await expect(
    createIssue({
      projectId: "p",
      reporterId: "actor",
      title: "Test",
      assignee: "other",
      description: { type: "doc", content: [] },
      status: "todo",
      priority: 0,
      labels: [],
      type: "task",
    }),
  ).rejects.toThrow("issue.assign");
  expect(requirePermission).toHaveBeenCalledWith("issue.assign", {
    projectId: "p",
  });
});
