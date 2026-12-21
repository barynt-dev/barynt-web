import { describe, expect, it } from "bun:test";
import { remapRules } from "@/features/workflow/references";

// Stored filters name statuses and types by key and priorities by level
// (BARY-282): deleting or reordering a value rewrites them.

describe("remapRules", () => {
  const map = new Map<string | number, string | number>([["qa", "done"]]);

  it("rewrites a single value of the matching field", () => {
    expect(
      remapRules({ field: "status", is: "is", value: "qa" }, "status", map),
    ).toEqual({ field: "status", is: "is", value: "done" });
  });

  it("rewrites lists and drops the duplicates the change creates", () => {
    expect(
      remapRules(
        { field: "status", is: "in", value: ["qa", "todo", "done"] },
        "status",
        map,
      ),
    ).toEqual({ field: "status", is: "in", value: ["done", "todo"] });
  });

  it("leaves other fields alone, even with the same value", () => {
    const rule = { field: "type", is: "is", value: "qa" };
    expect(remapRules(rule, "status", map)).toBe(rule);
  });

  it("walks nested groups and arrays", () => {
    const filter = {
      op: "and",
      rules: [
        { field: "status", value: "qa" },
        { op: "or", rules: [{ field: "status", value: ["qa"] }] },
      ],
    };
    expect(remapRules(filter, "status", map)).toEqual({
      op: "and",
      rules: [
        { field: "status", value: "done" },
        { op: "or", rules: [{ field: "status", value: ["done"] }] },
      ],
    });
  });

  it("returns the same object when nothing changed", () => {
    const filter = { rules: [{ field: "status", value: "todo" }] };
    expect(remapRules(filter, "status", map)).toBe(filter);
  });

  it("maps priority levels as numbers", () => {
    const swap = new Map<string | number, string | number>([
      [3, 4],
      [4, 3],
    ]);
    expect(
      remapRules({ field: "priority", value: [4, 1] }, "priority", swap),
    ).toEqual({ field: "priority", value: [3, 1] });
  });
});
