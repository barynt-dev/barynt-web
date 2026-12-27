import { describe, expect, it } from "bun:test";
import { normalizeStoryPoints } from "@/features/issues/fields/story-points";

describe("normalizeStoryPoints (BARY-317)", () => {
  it("keeps whole numbers", () => {
    expect(normalizeStoryPoints(0)).toBe(0);
    expect(normalizeStoryPoints(8)).toBe(8);
  });

  it("rounds what an Int column would refuse", () => {
    expect(normalizeStoryPoints(1.5)).toBe(2);
    expect(normalizeStoryPoints(2.4)).toBe(2);
  });

  it("never goes below zero", () => {
    expect(normalizeStoryPoints(-3)).toBe(0);
  });

  it("clears anything that isn't a number", () => {
    expect(normalizeStoryPoints(null)).toBeNull();
    expect(normalizeStoryPoints(undefined)).toBeNull();
    expect(normalizeStoryPoints(Number.NaN)).toBeNull();
    expect(normalizeStoryPoints(Number.POSITIVE_INFINITY)).toBeNull();
  });
});
