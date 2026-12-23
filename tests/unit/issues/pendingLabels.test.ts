import { describe, expect, it } from "bun:test";
import {
  currentLabels,
  pendingSettled,
  toggleLabelId,
} from "@/features/issues/fields/pending-labels";

describe("pending labels (BARY-325)", () => {
  it("keeps the first of two quick picks", () => {
    // "bug", then "ui" before the first save is back.
    const saved: string[] = [];
    const first = toggleLabelId(currentLabels(null, "i1", saved), "bug");
    const pending = { issueId: "i1", labels: first };
    const second = toggleLabelId(currentLabels(pending, "i1", saved), "ui");
    expect(second).toEqual(["bug", "ui"]);
  });

  it("removes a label that is already set", () => {
    expect(toggleLabelId(["bug", "ui"], "bug")).toEqual(["ui"]);
  });

  it("shows the saved list without a pending one, or for another issue", () => {
    expect(currentLabels(null, "i1", ["a"])).toEqual(["a"]);
    expect(
      currentLabels({ issueId: "i2", labels: ["b"] }, "i1", ["a"]),
    ).toEqual(["a"]);
  });

  it("settles once the server caught up, not on an intermediate state", () => {
    const pending = { issueId: "i1", labels: ["bug", "ui"] };
    expect(pendingSettled(pending, "i1", ["bug"])).toBe(false);
    expect(pendingSettled(pending, "i1", ["bug", "ui"])).toBe(true);
    expect(pendingSettled(pending, "i2", [])).toBe(true);
    expect(pendingSettled(null, "i1", [])).toBe(false);
  });
});
