import { beforeEach, describe, expect, it, mock } from "bun:test";

const mockLabelFindMany = mock();
mock.module("@/lib/db", () => ({
  db: { label: { findMany: mockLabelFindMany } },
}));

import { labelsOfWorkspace } from "@/lib/labels";

describe("labelsOfWorkspace()", () => {
  beforeEach(() => mockLabelFindMany.mockReset());

  it("drops labels of another workspace and duplicates", async () => {
    mockLabelFindMany.mockResolvedValue([{ id: "l-1" }]);
    expect(
      await labelsOfWorkspace(["l-1", "l-foreign", "l-1"], "ws-1"),
    ).toEqual(["l-1"]);
    expect(mockLabelFindMany.mock.calls[0][0].where).toEqual({
      id: { in: ["l-1", "l-foreign"] },
      workspaceId: "ws-1",
    });
  });

  it("asks nothing for an empty list", async () => {
    expect(await labelsOfWorkspace([], "ws-1")).toEqual([]);
    expect(mockLabelFindMany).not.toHaveBeenCalled();
  });
});
