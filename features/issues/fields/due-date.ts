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

/** Today, the viewer's calendar day, in the stored form (midnight UTC). */
export function todayAsDueDate(now: Date = new Date()): number {
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
}

/** Past its day and not yet done. The due day itself is not overdue. */
export function isOverdue(
  dueDate: number,
  closed: boolean,
  now: Date = new Date(),
): boolean {
  return !closed && dueDate < todayAsDueDate(now);
}

/** Due today or within `days` more days, and not yet done. */
export function isDueSoon(
  dueDate: number,
  closed: boolean,
  days: number,
  now: Date = new Date(),
): boolean {
  const today = todayAsDueDate(now);
  return !closed && dueDate >= today && dueDate <= today + days * DAY;
}
