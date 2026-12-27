/**
 * Due dates are stored as midnight UTC of their day (BARY-322): a calendar
 * day, not a moment. Formatted in the viewer's own zone, west of UTC the
 * day before shows; compared with `Date.now()`, the whole due day counts as
 * overdue. Everything that shows or judges a due date goes through here.
 */

const DAY = 24 * 60 * 60 * 1000;

/** `Intl` options that show the stored day, whatever the viewer's zone. */
export function dueDateFormat<T extends Intl.DateTimeFormatOptions>(
  options: T,
): T & { timeZone: "UTC" } {
  return { ...options, timeZone: "UTC" };
}

/**
 * Today, the viewer's calendar day, in the stored form (midnight UTC).
 * `timeZone` is the account's zone (next-intl's `useTimeZone()` /
 * `getTimeZone()`): server and browser then agree on the day, and it's the
 * person's day even when the browser or server sits elsewhere. Without it,
 * the runtime's own zone.
 */
export function todayAsDueDate(
  now: Date = new Date(),
  timeZone?: string,
): number {
  if (!timeZone)
    return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(now);
  const part = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value);
  return Date.UTC(part("year"), part("month") - 1, part("day"));
}

/** Past its day and not yet done. The due day itself is not overdue. */
export function isOverdue(
  dueDate: number,
  closed: boolean,
  now: Date = new Date(),
  timeZone?: string,
): boolean {
  return !closed && dueDate < todayAsDueDate(now, timeZone);
}

/** Due today or within `days` more days, and not yet done. */
export function isDueSoon(
  dueDate: number,
  closed: boolean,
  days: number,
  now: Date = new Date(),
  timeZone?: string,
): boolean {
  const today = todayAsDueDate(now, timeZone);
  return !closed && dueDate >= today && dueDate <= today + days * DAY;
}

/** Parses a `dueDate` input string (ISO 8601) into a `Date`. `null`/`undefined`
 *  both mean "no due date" — `createIssueForUser` doesn't need to tell them
 *  apart (a brand-new issue has no "before" state either way);
 *  `updateIssueForUser` only calls this once it has already checked
 *  `patch.dueDate !== undefined`, so there `undefined` never reaches here.
 *  The literal `"invalid"` return lets the caller turn an unparseable
 *  string into a 422 rather than silently storing `Invalid Date`. */
export function parseDueDateInput(
  value: string | null | undefined,
): Date | null | "invalid" {
  if (value === undefined || value === null) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "invalid";
  // A due date is a calendar day, stored as midnight UTC (BARY-322/335).
  // The day as written wins over any time part: "2026-12-26T23:00-05:00"
  // is due on the 26th, not on the UTC day that moment falls in.
  const day = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return day
    ? new Date(Date.UTC(Number(day[1]), Number(day[2]) - 1, Number(day[3])))
    : new Date(
        Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
      );
}
