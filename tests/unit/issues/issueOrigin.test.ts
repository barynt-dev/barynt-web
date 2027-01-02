import { describe, expect, it } from "bun:test";
import {
  carriedOrigin,
  expectIssueOrigin,
  isNative,
  issueOnPage,
  issueOrigin,
  originBehind,
  originFor,
  originPlace,
  rememberIssueOrigin,
  replacedOrigin,
  takeExpectedOrigin,
} from "@/features/issues/navigation/issue-origin";

function memoryStore() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

describe("issue origin per history entry", () => {
  it("returns the view an issue page was opened from", () => {
    const store = memoryStore();
    rememberIssueOrigin(
      "e2",
      "WEB-7",
      {
        href: "/acme/project/web/list?status=todo",
        fromEntry: "e1",
        native: true,
      },
      store,
    );
    expect(issueOrigin("e2", "WEB-7", store)).toEqual({
      href: "/acme/project/web/list?status=todo",
      fromEntry: "e1",
      native: true,
    });
  });

  it("keeps two visits of the same issue apart", () => {
    const store = memoryStore();
    rememberIssueOrigin(
      "e2",
      "WEB-7",
      { href: "/acme/project/web/list" },
      store,
    );
    rememberIssueOrigin("e5", "WEB-7", { href: "/acme/dashboard" }, store);
    // Back to the first visit: it still leads to the list.
    expect(issueOrigin("e2", "WEB-7", store)?.href).toBe(
      "/acme/project/web/list",
    );
    expect(issueOrigin("e5", "WEB-7", store)?.href).toBe("/acme/dashboard");
  });

  it("knows nothing for an entry it never saw (a bookmark, a typed address)", () => {
    const store = memoryStore();
    rememberIssueOrigin("e2", "WEB-7", { href: "/acme/dashboard" }, store);
    expect(issueOrigin("e9", "WEB-7", store)).toBeNull();
    expect(issueOrigin(undefined, "WEB-7", store)).toBeNull();
  });

  it("doesn't hand an entry's origin to another issue on it", () => {
    const store = memoryStore();
    rememberIssueOrigin("e2", "WEB-7", { href: "/acme/dashboard" }, store);
    // A replace put another issue on the same entry.
    expect(issueOrigin("e2", "WEB-8", store)).toBeNull();
    expect(issueOrigin("e2", "web-7", store)?.href).toBe("/acme/dashboard");
  });

  it("forgets the oldest entries once it holds too many", () => {
    const store = memoryStore();
    for (let i = 0; i < 110; i++)
      rememberIssueOrigin(`e${i}`, "WEB-1", { href: `/a/${i}` }, store);
    expect(issueOrigin("e0", "WEB-1", store)).toBeNull();
    expect(issueOrigin("e109", "WEB-1", store)?.href).toBe("/a/109");
  });

  it("copes with storage that isn't there or holds garbage", () => {
    expect(issueOrigin("e1", "WEB-7", null)).toBeNull();
    rememberIssueOrigin("e1", "WEB-7", { href: "/x" }, null);
    const store = memoryStore();
    store.setItem("issue-origins", "{not json");
    expect(issueOrigin("e1", "WEB-7", store)).toBeNull();
  });
});

describe("carriedOrigin (prev/next, a moved issue)", () => {
  it("passes the origin on, never as the browser's back", () => {
    expect(
      carriedOrigin(
        { href: "/acme/project/web/list", fromEntry: "e1", native: true },
        "WEB-8",
        memoryStore(),
      ),
    ).toEqual({ href: "/acme/project/web/list", fromEntry: "e1" });
  });

  it("never leads an issue to itself (list → 7 → 8 → previous)", () => {
    const store = memoryStore();
    rememberIssueOrigin(
      "e2",
      "WEB-7",
      { href: "/acme/project/web/list", fromEntry: "e1" },
      store,
    );
    rememberIssueOrigin(
      "e3",
      "WEB-8",
      { href: "/acme/issue/web-7", fromEntry: "e2" },
      store,
    );
    // Stepping from 8 back to 7 with "previous": 7 gets 7's own origin.
    const origin = issueOrigin("e3", "WEB-8", store);
    expect(carriedOrigin(origin, "WEB-7", store)).toEqual({
      href: "/acme/project/web/list",
      fromEntry: "e1",
    });
  });

  it("gives none when the only way back is the issue itself", () => {
    const store = memoryStore();
    expect(
      carriedOrigin({ href: "/acme/issue/web-7" }, "WEB-7", store),
    ).toBeNull();
    expect(carriedOrigin(null, "WEB-7", store)).toBeNull();
  });
});

describe("replacedOrigin (prev/next in place)", () => {
  it("keeps the browser's back while the entry before is still the list", () => {
    // list (e1) → 7 pushed (e2) → next replaces 7 with 8 on the same slot:
    // the entry before 8 is still the list.
    expect(
      replacedOrigin(
        { href: "/acme/project/web/list", fromEntry: "e1", native: true },
        "WEB-8",
        memoryStore(),
      ),
    ).toEqual({
      href: "/acme/project/web/list",
      fromEntry: "e1",
      native: true,
    });
  });

  it("stays a fresh visit when the origin wasn't the browser's back", () => {
    expect(
      replacedOrigin(
        { href: "/acme/project/web/list", fromEntry: "e1" },
        "WEB-8",
        memoryStore(),
      ),
    ).toEqual({ href: "/acme/project/web/list", fromEntry: "e1" });
  });

  it("drops the browser's back once it walks past the issue itself", () => {
    const store = memoryStore();
    rememberIssueOrigin(
      "e2",
      "WEB-7",
      { href: "/acme/project/web/list", fromEntry: "e1", native: true },
      store,
    );
    // 7 → 8 pushed (e3, native to 7); previous replaces 8 with 7: the entry
    // before is 7's, not the list's.
    expect(
      replacedOrigin(
        { href: "/acme/issue/web-7", fromEntry: "e2", native: true },
        "WEB-7",
        store,
      ),
    ).toEqual({ href: "/acme/project/web/list", fromEntry: "e1" });
  });
});

describe("isNative (is the entry before the origin?)", () => {
  const view = { href: "/acme/project/web/list", panel: false };
  const panel = { href: "/acme/project/web/list", panel: true };

  it("is true after a push from the origin, not from its panel", () => {
    expect(isNative("push", "e2", "e1", view, new Map())).toBe(true);
    expect(isNative("push", "e2", "e1", panel, new Map())).toBe(false);
    expect(isNative("push", "e1", "e1", view, new Map())).toBe(false);
  });

  it("is true when the full page replaced a panel pushed from that view", () => {
    const arrivals = new Map([
      ["e2", { from: "/acme/project/web/list", step: "push" as const }],
    ]);
    expect(isNative("replace", "e3", "e2", panel, arrivals)).toBe(true);
  });

  it("is false for a panel that was loaded directly or came otherwise", () => {
    expect(isNative("replace", "e3", "e2", panel, new Map())).toBe(false);
    const fromElsewhere = new Map([
      ["e2", { from: "/acme/dashboard", step: "push" as const }],
    ]);
    expect(isNative("replace", "e3", "e2", panel, fromElsewhere)).toBe(false);
    expect(isNative(null, "e3", "e2", view, new Map())).toBe(false);
  });
});

describe("originBehind (the back arrow stepping to an issue without the browser)", () => {
  it("gives the issue it leads to that issue's own way back", () => {
    const store = memoryStore();
    rememberIssueOrigin(
      "e2",
      "WEB-7",
      { href: "/acme/project/web/list", fromEntry: "e1" },
      store,
    );
    rememberIssueOrigin(
      "e3",
      "WEB-8",
      { href: "/acme/issue/web-7", fromEntry: "e2" },
      store,
    );
    expect(
      originBehind({ href: "/acme/issue/web-7", fromEntry: "e2" }, store),
    ).toEqual({
      href: "/acme/project/web/list",
      fromEntry: "e1",
    });
  });

  it("walks a chain that came round to an earlier issue without looping", () => {
    // list → A (e2) → B (e3) → C (e4) → A again (e5)
    const store = memoryStore();
    rememberIssueOrigin(
      "e2",
      "A-1",
      { href: "/w/list", fromEntry: "e1" },
      store,
    );
    rememberIssueOrigin(
      "e3",
      "B-1",
      { href: "/w/issue/a-1", fromEntry: "e2" },
      store,
    );
    rememberIssueOrigin(
      "e4",
      "C-1",
      { href: "/w/issue/b-1", fromEntry: "e3" },
      store,
    );
    rememberIssueOrigin(
      "e5",
      "A-1",
      { href: "/w/issue/c-1", fromEntry: "e4" },
      store,
    );
    const steps: string[] = [];
    let origin = issueOrigin("e5", "A-1", store);
    for (let i = 0; origin && i < 10; i++) {
      steps.push(origin.href);
      origin = originBehind(origin, store);
    }
    expect(steps).toEqual([
      "/w/issue/c-1",
      "/w/issue/b-1",
      "/w/issue/a-1",
      "/w/list",
    ]);
  });

  it("is nothing for a view", () => {
    expect(originBehind({ href: "/acme/dashboard" }, memoryStore())).toBeNull();
  });
});

describe("expected origins", () => {
  it("applies only to the issue it was said for", () => {
    expectIssueOrigin("web-8", { href: "/acme/list" });
    expect(takeExpectedOrigin("WEB-8")).toEqual({
      issue: "WEB-8",
      origin: { href: "/acme/list" },
    });
    expect(takeExpectedOrigin("WEB-8")).toBeNull();
  });

  it("is dropped by a navigation that went elsewhere", () => {
    expectIssueOrigin("WEB-8", null);
    expect(takeExpectedOrigin(null)).toBeNull();
    expect(takeExpectedOrigin("WEB-8")).toBeNull();
  });
});

describe("originFor", () => {
  it("is the page an issue page was reached from", () => {
    expect(originFor("/acme/dashboard?range=30d", "/acme/issue/web-7")).toEqual(
      {
        href: "/acme/dashboard?range=30d",
        panel: false,
      },
    );
  });

  it("leaves the side panel's parameter out, and says it was there", () => {
    expect(
      originFor(
        "/acme/project/web/list?status=todo&issue=WEB-7",
        "/acme/issue/web-7",
      ),
    ).toEqual({ href: "/acme/project/web/list?status=todo", panel: true });
  });

  it("is nothing for pages that aren't an issue, or the same issue", () => {
    expect(originFor("/acme/issue/web-7", "/acme/dashboard")).toBeNull();
    expect(
      originFor("/acme/issue/web-7", "/acme/issue/WEB-7?comment=c1"),
    ).toBeNull();
  });

  it("leads from one issue to the next", () => {
    expect(originFor("/acme/issue/web-7", "/acme/issue/web-9")?.href).toBe(
      "/acme/issue/web-7",
    );
  });
});

describe("issueOnPage", () => {
  it("reads the issue off its page's address", () => {
    expect(issueOnPage("/acme/issue/web-7")).toBe("WEB-7");
    expect(issueOnPage("/acme/issue/web-7?comment=c1")).toBe("WEB-7");
    expect(issueOnPage("/acme/project/web/list?issue=WEB-7")).toBeNull();
  });
});

describe("originPlace", () => {
  it.each([
    ["/acme/dashboard?range=30d", "dashboard"],
    ["/acme/project/web/overview", "dashboard"],
    ["/acme/inbox?scope=project", "inbox"],
    ["/acme/issues", "board"],
    ["/acme/project/web", "board"],
    ["/acme/issues/list", "list"],
    ["/acme/project/web/list?status=todo", "list"],
    ["/acme/my", "myIssues"],
    ["/acme/my/list", "myIssues"],
    ["/acme/view/open-bugs", "view"],
    ["/acme/project/web/view/mine", "view"],
    ["/acme/settings/activity", "other"],
  ])("names %s as %s", (href, kind) => {
    expect(originPlace(href).kind).toBe(kind as never);
  });

  it("names another issue by its reference", () => {
    expect(originPlace("/acme/issue/web-7")).toEqual({
      kind: "issue",
      ref: "WEB-7",
    });
  });
});

describe("reading stored and typed addresses (BARY-352)", () => {
  it("ignores an issue address with a broken escape", async () => {
    const { issueOnPage } = await import(
      "@/features/issues/navigation/issue-origin"
    );
    expect(issueOnPage("/ws/issue/%E0%A4%A")).toBeNull();
    expect(issueOnPage("/ws/issue/web-7")).toBe("WEB-7");
  });

  it("lets only PREFIX-123 references into an address", async () => {
    const { isIssueRef } = await import(
      "@/features/issues/navigation/issue-origin"
    );
    expect(isIssueRef("WEB-12")).toBe(true);
    expect(isIssueRef("mob2-7")).toBe(true);
    expect(isIssueRef("../../admin")).toBe(false);
    expect(isIssueRef("WEB-12/../x")).toBe(false);
    expect(isIssueRef("WEB-")).toBe(false);
  });

  it("only leads back to paths on this site", async () => {
    const { isLocalPath } = await import(
      "@/features/issues/navigation/issue-origin"
    );
    expect(isLocalPath("/ws/issues?status=todo")).toBe(true);
    expect(isLocalPath("//evil.example/x")).toBe(false);
    expect(isLocalPath("/\\evil.example")).toBe(false);
    expect(isLocalPath("https://evil.example")).toBe(false);
    expect(isLocalPath(42)).toBe(false);
  });
});
