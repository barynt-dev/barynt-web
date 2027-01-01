import { isEmptyDoc, isPMDoc } from "@/lib/richtext/doc";
import type { PMDoc } from "@/lib/richtext/types";

/**
 * Unsaved rich-text drafts, kept per field in `sessionStorage` (BARY-340).
 *
 * The issue panel remounts its body per issue (BARY-316), so switching
 * issues with j/k or a click drops whatever was being typed. Kept here, the
 * draft comes back when the person returns to that issue — in this tab, for
 * this session. Not in the database: a draft is nobody else's business, and
 * it must not outlive the tab on a shared computer.
 *
 * Browser only, and every access is guarded: private modes, a full quota or
 * a server render simply mean no draft.
 */
const PREFIX = "barynt:draft:";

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
    if (isEmptyDoc(doc)) window.sessionStorage.removeItem(PREFIX + key);
    else window.sessionStorage.setItem(PREFIX + key, JSON.stringify(doc));
  } catch {
    // No storage, no draft.
  }
}

export function clearDraft(key: string): void {
  try {
    window.sessionStorage.removeItem(PREFIX + key);
  } catch {
    // No storage, nothing to clear.
  }
}

/** The keys the issue panel uses — one place, so nothing collides. */
export const issueDraftKey = {
  description: (issueId: string) => `issue:${issueId}:description`,
  comment: (issueId: string) => `issue:${issueId}:comment`,
};
