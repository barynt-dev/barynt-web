// No dependencies: runs in tests as it is.
import { bucketKey } from "@/lib/buckets";

/** Open issues as board parameters: neither completed nor canceled. */
export const OPEN_PARAM: [string, string] = [
  "statusCategory.not",
  "completed,canceled",
];

/** "In work, untouched for `days`": since midnight that many days ago, as
 *  the board's `updated.before` counts it — so list and widget agree. */
export function staleSince(days: number, now = new Date()): Date {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  day.setDate(day.getDate() - days);
  return day;
}

/**
 * The "needs attention" condition as board parameters (BARY-345): open, and
 * overdue OR of an attention priority (3 and up) OR in work and stale — one
 * `or` group, which the board ANDs with everything else in the address.
 */
export function attentionParams(
  priorities: { id: number; key: string }[],
  staleBefore: Date,
): [string, string][] {
  const urgent = priorities
    .filter((p) => p.id >= 3)
    .sort((a, b) => a.id - b.id)[0];
  const any = [
    "dueDate.within:overdue",
    ...(urgent ? [`priority.gte:${urgent.key}`] : []),
    `statusCategory:started~updated.before:${bucketKey(staleBefore)}`,
  ];
  return [OPEN_PARAM, ["or", any.join(";")]];
}
