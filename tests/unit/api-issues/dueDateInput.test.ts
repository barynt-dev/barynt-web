import { describe, expect, it, mock } from "bun:test";

mock.module("@/lib/db", () => ({ db: {} }));

const { parseDueDateInput } = await import("@/features/api-v1/mutations");

const day = (d: number) => new Date(Date.UTC(2026, 11, d));

describe("parseDueDateInput (BARY-335)", () => {
  it("stores a plain date as midnight UTC of that day", () => {
    expect(parseDueDateInput("2026-12-26")).toEqual(day(26));
  });

  it("keeps the day as written when a time comes along", () => {
    expect(parseDueDateInput("2026-12-26T23:00:00-05:00")).toEqual(day(26));
    expect(parseDueDateInput("2026-12-26T00:30:00+02:00")).toEqual(day(26));
  });

  it("rejects what isn't a date and passes null through", () => {
    expect(parseDueDateInput("tomorrow")).toBe("invalid");
    expect(parseDueDateInput("2026-13-40")).toBe("invalid");
    expect(parseDueDateInput(null)).toBeNull();
  });
});
