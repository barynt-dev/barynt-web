import { describe, expect, it } from "bun:test";
import {
  dueDateFormat,
  isDueSoon,
  isOverdue,
  todayAsDueDate,
} from "@/features/issues/fields/due-date";

const DAY = 24 * 60 * 60 * 1000;
// A due date as stored: midnight UTC of 24 Dec 2026.
const DUE = Date.UTC(2026, 11, 24);
// Late evening of the due day, local time.
const DUE_DAY_EVENING = new Date(2026, 11, 24, 22, 0);

describe("due dates (BARY-322)", () => {
  it("shows the stored day in any time zone", () => {
    const options = { month: "short", day: "numeric" } as const;
    const inNewYork = (o: Intl.DateTimeFormatOptions) =>
      new Intl.DateTimeFormat("en-US", {
        timeZone: "America/New_York",
        ...o,
      }).format(DUE);
    // In the viewer's zone, New York sees the day before …
    expect(inNewYork(options)).toBe("Dec 23");
    // … the helper's UTC keeps the stored day.
    expect(inNewYork(dueDateFormat(options))).toBe("Dec 24");
  });

  it("puts today in the stored form", () => {
    expect(todayAsDueDate(DUE_DAY_EVENING)).toBe(DUE);
  });

  it("is not overdue on the due day itself", () => {
    expect(isOverdue(DUE, false, DUE_DAY_EVENING)).toBe(false);
  });

  it("is overdue the day after, unless done", () => {
    const nextDay = new Date(2026, 11, 25, 8, 0);
    expect(isOverdue(DUE, false, nextDay)).toBe(true);
    expect(isOverdue(DUE, true, nextDay)).toBe(false);
  });

  it("counts the due day as due soon", () => {
    expect(isDueSoon(DUE, false, 3, DUE_DAY_EVENING)).toBe(true);
    expect(isDueSoon(DUE + 3 * DAY, false, 3, DUE_DAY_EVENING)).toBe(true);
    expect(isDueSoon(DUE + 4 * DAY, false, 3, DUE_DAY_EVENING)).toBe(false);
    expect(isDueSoon(DUE, true, 3, DUE_DAY_EVENING)).toBe(false);
  });

  it("takes the account's day when given its zone", () => {
    // 23:30 UTC on 24 Dec: already the 25th in Berlin, still the 24th in
    // New York.
    const now = new Date(Date.UTC(2026, 11, 24, 23, 30));
    expect(todayAsDueDate(now, "Europe/Berlin")).toBe(Date.UTC(2026, 11, 25));
    expect(todayAsDueDate(now, "America/New_York")).toBe(DUE);
    expect(isOverdue(DUE, false, now, "Europe/Berlin")).toBe(true);
    expect(isOverdue(DUE, false, now, "America/New_York")).toBe(false);
    expect(isDueSoon(DUE, false, 3, now, "America/New_York")).toBe(true);
  });
});
