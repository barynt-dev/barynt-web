import { stripAttachmentAttrs } from "@/lib/richtext/attachments";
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

/** Fired on `window` whenever a draft is written or removed, so every field
 *  showing the same draft follows (two widgets of one field, BARY-340). */
const DRAFT_CHANGED_EVENT = "barynt:draft-changed";
interface DraftChange {
  key: string;
  /** The new draft, or `null` once it's gone. */
  doc: PMDoc | null;
  /** Who wrote it, if they said — so a field can skip its own changes. */
  source?: string;
}

/** The content of a document, in a form that survives the trip through the
 *  database: JSONB orders keys its own way, and attachments come back with
 *  freshly signed URLs (`stripAttachmentAttrs`, as the save does). */
function canonical(value: unknown): string {
  const doc = isPMDoc(value) ? stripAttachmentAttrs(value) : value;
  return JSON.stringify(doc, (_key, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v as Record<string, unknown>).sort(([a], [b]) =>
            a < b ? -1 : a > b ? 1 : 0,
          ),
        )
      : v,
  );
}

/** Same content, whatever object (or database round trip) it came in. */
export function sameDoc(a: unknown, b: unknown): boolean {
  return canonical(a) === canonical(b);
}

function announce(key: string, doc: PMDoc | null, source?: string) {
  try {
    window.dispatchEvent(
      new CustomEvent<DraftChange>(DRAFT_CHANGED_EVENT, {
        detail: { key: PREFIX + key, doc, source },
      }),
    );
  } catch {
    // Nobody to tell.
  }
}

/** Calls `fn` whenever the draft under `key` is written (with it) or removed
 *  (with `null`), by any field in this tab, with the writer's `source`.
 *  Returns the unsubscribe. */
export function onDraftChange(
  key: string,
  fn: (doc: PMDoc | null, source: string | undefined) => void,
): () => void {
  const listener = (event: Event) => {
    const { detail } = event as CustomEvent<DraftChange>;
    if (detail?.key === PREFIX + key) fn(detail.doc, detail.source);
  };
  try {
    window.addEventListener(DRAFT_CHANGED_EVENT, listener);
    return () => window.removeEventListener(DRAFT_CHANGED_EVENT, listener);
  } catch {
    return () => {};
  }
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

/** An empty document removes the draft. `false` when it couldn't be kept
 *  (no storage, quota full) — storage then isn't the truth to go by. */
export function saveDraft(key: string, doc: PMDoc, source?: string): boolean {
  if (isEmptyDoc(doc)) return clearDraft(key, source);
  try {
    window.sessionStorage.setItem(PREFIX + key, JSON.stringify(doc));
  } catch {
    return false;
  }
  announce(key, doc, source);
  return true;
}

export function clearDraft(key: string, source?: string): boolean {
  try {
    window.sessionStorage.removeItem(PREFIX + key);
  } catch {
    return false;
  }
  announce(key, null, source);
  return true;
}

/**
 * Removes every draft in this tab — on sign-out (BARY-353): the keys keep
 * them from the next account's fields, but on a shared computer the text
 * (and its attachments' signed URLs) shouldn't stay in the tab at all.
 */
export function clearAllDrafts(): void {
  try {
    const storage = window.sessionStorage;
    const keys: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key?.startsWith(PREFIX)) keys.push(key);
    }
    for (const key of keys) storage.removeItem(key);
  } catch {
    // No storage: nothing kept.
  }
}

/** Removes the draft only while it still holds `doc` — a save that finishes
 *  late must not delete a newer draft typed in the meantime. */
export function clearDraftIf(key: string, doc: PMDoc, source?: string): void {
  const stored = loadDraft(key);
  if (!stored || sameDoc(stored, doc)) clearDraft(key, source);
}

/** The keys the issue panel uses — one place, so nothing collides. Per
 *  user: a draft is its writer's, not the next person's in this tab. */
export const issueDraftKey = {
  description: (userId: string, issueId: string) =>
    `user:${userId}:issue:${issueId}:description`,
  comment: (userId: string, issueId: string) =>
    `user:${userId}:issue:${issueId}:comment`,
};
