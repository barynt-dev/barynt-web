import { beforeEach, describe, expect, it, mock } from "bun:test";

const mockLabelFindMany = mock();
mock.module("@/lib/db", () => ({
  db: { label: { findMany: mockLabelFindMany } },
}));

import { labelsForProject } from "@/lib/labels";

const WHERE = { workspaceId: "ws-1", projectId: "p-1" };

describe("labelsForProject()", () => {
  beforeEach(() => mockLabelFindMany.mockReset());

  it("keeps workspace-wide and own-project labels only, without duplicates", async () => {
    mockLabelFindMany.mockResolvedValue([{ id: "l-1" }]);
    expect(await labelsForProject(["l-1", "l-private", "l-1"], WHERE)).toEqual([
      "l-1",
    ]);
    expect(mockLabelFindMany.mock.calls[0][0].where).toEqual({
      id: { in: ["l-1", "l-private"] },
      workspaceId: "ws-1",
      OR: [{ projectId: null }, { projectId: "p-1" }],
    });
  });

  it("asks nothing for an empty list", async () => {
    expect(await labelsForProject([], WHERE)).toEqual([]);
    expect(mockLabelFindMany).not.toHaveBeenCalled();
  });
});
