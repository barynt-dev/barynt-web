import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import {
  clearAllDrafts,
  clearDraft,
  clearDraftIf,
  issueDraftKey,
  loadDraft,
  onDraftChange,
  sameDoc,
  saveDraft,
} from "@/lib/richtext/drafts";
import type { PMDoc } from "@/lib/richtext/types";

const doc = (text: string): PMDoc => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

// A minimal stand-in for the browser's sessionStorage.
function installStorage() {
  const store = new Map<string, string>();
  const events = new EventTarget();
  (globalThis as { window?: unknown }).window = {
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
    dispatchEvent: events.dispatchEvent.bind(events),
    sessionStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      get length() {
        return store.size;
      },
      key: (i: number) => [...store.keys()][i] ?? null,
    },
  };
  return store;
}

describe("rich-text drafts (BARY-340)", () => {
  let store: Map<string, string>;
  beforeEach(() => {
    store = installStorage();
  });
  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
  });

  it("keeps a draft per key and gives it back", () => {
    saveDraft(issueDraftKey.comment("u1", "i1"), doc("hello"));
    expect(loadDraft(issueDraftKey.comment("u1", "i1"))).toEqual(doc("hello"));
    expect(loadDraft(issueDraftKey.comment("u1", "i2"))).toBeNull();
    expect(loadDraft(issueDraftKey.description("u1", "i1"))).toBeNull();
  });

  it("drops the draft when it's emptied or cleared", () => {
    const key = issueDraftKey.description("u1", "i1");
    saveDraft(key, doc("x"));
    saveDraft(key, { type: "doc", content: [{ type: "paragraph" }] });
    expect(loadDraft(key)).toBeNull();
    saveDraft(key, doc("y"));
    clearDraft(key);
    expect(store.size).toBe(0);
  });

  it("ignores anything that isn't a document", () => {
    store.set("barynt:draft:user:u1:issue:i1:comment", "{not json");
    expect(loadDraft(issueDraftKey.comment("u1", "i1"))).toBeNull();
    store.set(
      "barynt:draft:user:u1:issue:i1:comment",
      JSON.stringify({ a: 1 }),
    );
    expect(loadDraft(issueDraftKey.comment("u1", "i1"))).toBeNull();
  });

  it("does nothing without storage (server, private mode)", () => {
    delete (globalThis as { window?: unknown }).window;
    expect(() => saveDraft("k", doc("x"))).not.toThrow();
    expect(loadDraft("k")).toBeNull();
    expect(() => clearDraft("k")).not.toThrow();
  });

  it("clears every draft on sign-out, and nothing else (BARY-353)", () => {
    saveDraft(issueDraftKey.comment("u1", "i1"), doc("a"));
    saveDraft(issueDraftKey.description("u1", "i2"), doc("b"));
    store.set("barynt:visits", "3");
    clearAllDrafts();
    expect([...store.keys()]).toEqual(["barynt:visits"]);
  });

  it("keeps one user's drafts from the next one in the same tab", () => {
    saveDraft(issueDraftKey.comment("u1", "i1"), doc("mine"));
    expect(loadDraft(issueDraftKey.comment("u2", "i1"))).toBeNull();
  });

  it("clears only the draft that was sent", () => {
    const key = issueDraftKey.comment("u1", "i1");
    saveDraft(key, doc("newer"));
    clearDraftIf(key, doc("sent"));
    expect(loadDraft(key)).toEqual(doc("newer"));
    clearDraftIf(key, doc("newer"));
    expect(loadDraft(key)).toBeNull();
  });

  it("tells every field about a written or removed draft", () => {
    const key = issueDraftKey.description("u1", "i1");
    const seen: (PMDoc | null)[] = [];
    const off = onDraftChange(key, (d) => seen.push(d));
    const offOther = onDraftChange("other", () => seen.push(doc("wrong")));
    saveDraft(key, doc("x"));
    clearDraft(key);
    off();
    offOther();
    saveDraft(key, doc("after"));
    expect(seen).toEqual([doc("x"), null]);
  });

  it("compares content across a database round trip", () => {
    // JSONB reorders keys; attachments come back with signed URLs.
    const sent: PMDoc = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "hi" }] },
        { type: "attachment", attrs: { id: "a1", width: null } },
      ],
    };
    const loaded = {
      content: [
        { content: [{ text: "hi", type: "text" }], type: "paragraph" },
        {
          attrs: {
            width: null,
            url: "https://s3/x?sig",
            name: "x.png",
            id: "a1",
          },
          type: "attachment",
        },
      ],
      type: "doc",
    };
    expect(sameDoc(sent, loaded)).toBe(true);
    expect(sameDoc(sent, doc("hi"))).toBe(false);
  });

  it("says when storage refused a draft", () => {
    const key = issueDraftKey.comment("u1", "i1");
    expect(saveDraft(key, doc("ok"))).toBe(true);
    (
      window as unknown as { sessionStorage: { setItem: () => void } }
    ).sessionStorage.setItem = () => {
      throw new Error("QuotaExceededError");
    };
    expect(saveDraft(key, doc("too big"))).toBe(false);
  });
});
