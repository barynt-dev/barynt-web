import { isEmptyDoc, isPMDoc } from "@/lib/richtext/doc";
import type { PMDoc } from "@/lib/richtext/types";

/**
 * Unsaved rich-text drafts, kept per field in `sessionStorage` (BARY-340).
 *
 * The issue panel remounts its body per issue (BARY-316), so switching
 * issues with j/k or a click drops whatever was being typed. Kept here, the
 * draft comes back when the person returns to that issue — in this tab, for
 * this session. Not in the database: a draft is nobody else's business, and
 * it must not outlive the tab on a shared computer. Keys carry the user's
 * id, so signing in as someone else in the same tab shows none of them.
 *
 * Browser only, and every access is guarded: private modes, a full quota or
 * a server render simply mean no draft.
 */
const PREFIX = "barynt:draft:";

/** Fired on `window` (detail: the key) whenever a draft is removed, so every
 *  field showing the same draft's notice drops it too. */
export const DRAFT_CLEARED_EVENT = "barynt:draft-cleared";

/** Same content, whatever object it came in. */
export function sameDoc(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function loadDraft(key: string): PMDoc | null {
  try {
    const raw = window.sessionStorage.getItem(PREFIX + key);
    if (!raw) return null;
    const doc: unknown = JSON.parse(raw);
    return isPMDoc(doc) && !isEmptyDoc(doc) ? doc : null;
  } catch {
    return null;
  }
}

/** An empty document removes the draft. */
export function saveDraft(key: string, doc: PMDoc): void {
  try {
    if (isEmptyDoc(doc)) clearDraft(key);
    else window.sessionStorage.setItem(PREFIX + key, JSON.stringify(doc));
  } catch {
    // No storage, no draft.
  }
}

export function clearDraft(key: string): void {
  try {
    window.sessionStorage.removeItem(PREFIX + key);
    window.dispatchEvent(
      new CustomEvent(DRAFT_CLEARED_EVENT, { detail: PREFIX + key }),
    );
  } catch {
    // No storage, nothing to clear.
  }
}

/** Removes the draft only while it still holds `doc` — a save that finishes
 *  late must not delete a newer draft typed in the meantime. */
export function clearDraftIf(key: string, doc: PMDoc): void {
  const stored = loadDraft(key);
  if (!stored || sameDoc(stored, doc)) clearDraft(key);
}

/** Whether a `DRAFT_CLEARED_EVENT` is about `key`. */
export function isDraftClearedEvent(event: Event, key: string): boolean {
  return (event as CustomEvent<string>).detail === PREFIX + key;
}

/** The keys the issue panel uses — one place, so nothing collides. Per
 *  user: a draft is its writer's, not the next person's in this tab. */
export const issueDraftKey = {
  description: (userId: string, issueId: string) =>
    `user:${userId}:issue:${issueId}:description`,
  comment: (userId: string, issueId: string) =>
    `user:${userId}:issue:${issueId}:comment`,
};
