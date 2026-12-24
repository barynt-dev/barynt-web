/**
 * A label list sent to the server but not yet confirmed by it (BARY-325).
 *
 * The label picker stays open, so a second pick can come before the first
 * save is back. Built from the issue as the server last sent it, that pick
 * would send a list without the first label and drop it. Built from the
 * pending list, every patch carries all picks so far. It ends when the
 * latest pick's save is done or failed (`IssueLabels`), or when another
 * issue is shown — never just because the server's copy happens to match:
 * toggling a label on and off matches the original list while both saves
 * are still on their way, and an older refetch landing then would bring
 * the label back into the next pick.
 */
export interface PendingLabels {
  issueId: string;
  labels: string[];
}

/** The list to show and to build the next patch from. */
export function currentLabels(
  pending: PendingLabels | null,
  issueId: string,
  saved: string[],
): string[] {
  return pending?.issueId === issueId ? pending.labels : saved;
}

/** Whether the pending list belongs to an issue no longer shown. */
export function pendingSettled(
  pending: PendingLabels | null,
  issueId: string,
): boolean {
  return pending !== null && pending.issueId !== issueId;
}

/** The list with `id` added, or removed if it was there. */
export function toggleLabelId(labels: string[], id: string): string[] {
  return labels.includes(id) ? labels.filter((x) => x !== id) : [...labels, id];
}
