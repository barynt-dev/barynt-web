import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import {
  clearDraft,
  issueDraftKey,
  loadDraft,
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
  (globalThis as { window?: unknown }).window = {
    sessionStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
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
    saveDraft(issueDraftKey.comment("i1"), doc("hello"));
    expect(loadDraft(issueDraftKey.comment("i1"))).toEqual(doc("hello"));
    expect(loadDraft(issueDraftKey.comment("i2"))).toBeNull();
    expect(loadDraft(issueDraftKey.description("i1"))).toBeNull();
  });

  it("drops the draft when it's emptied or cleared", () => {
    const key = issueDraftKey.description("i1");
    saveDraft(key, doc("x"));
    saveDraft(key, { type: "doc", content: [{ type: "paragraph" }] });
    expect(loadDraft(key)).toBeNull();
    saveDraft(key, doc("y"));
    clearDraft(key);
    expect(store.size).toBe(0);
  });

  it("ignores anything that isn't a document", () => {
    store.set("barynt:draft:issue:i1:comment", "{not json");
    expect(loadDraft(issueDraftKey.comment("i1"))).toBeNull();
    store.set("barynt:draft:issue:i1:comment", JSON.stringify({ a: 1 }));
    expect(loadDraft(issueDraftKey.comment("i1"))).toBeNull();
  });

  it("does nothing without storage (server, private mode)", () => {
    delete (globalThis as { window?: unknown }).window;
    expect(() => saveDraft("k", doc("x"))).not.toThrow();
    expect(loadDraft("k")).toBeNull();
    expect(() => clearDraft("k")).not.toThrow();
  });
});
