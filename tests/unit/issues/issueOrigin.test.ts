import { describe, expect, it } from "bun:test";
import {
  carryIssueOrigin,
  issueOnPage,
  issueOrigin,
  issueOriginEntry,
  originFor,
  originPlace,
  rememberIssueOrigin,
  takeKeepIssueOrigin,
} from "@/features/issues/navigation/issue-origin";

function memoryStore() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

describe("issue origin", () => {
  it("returns the view an issue was opened from", () => {
    const store = memoryStore();
    rememberIssueOrigin("WEB-7", "/acme/project/web/list?status=todo", store);
    expect(issueOrigin("WEB-7", store)).toBe(
      "/acme/project/web/list?status=todo",
    );
  });

  it("knows nothing about an issue it wasn't asked to remember", () => {
    const store = memoryStore();
    rememberIssueOrigin("WEB-7", "/acme/project/web/list", store);
    // A later visit from elsewhere (a link, the inbox) must not follow it.
    expect(issueOrigin("WEB-8", store)).toBeNull();
  });

  it("keeps each issue's own origin, so a chain still leads back", () => {
    const store = memoryStore();
    rememberIssueOrigin("WEB-7", "/acme/project/web/list", store);
    rememberIssueOrigin("WEB-9", "/acme/issue/web-7", store);
    expect(issueOrigin("WEB-7", store)).toBe("/acme/project/web/list");
    expect(issueOrigin("WEB-9", store)).toBe("/acme/issue/web-7");
  });

  it("matches the issue whatever its case in the address", () => {
    const store = memoryStore();
    rememberIssueOrigin("web-7", "/acme/dashboard", store);
    expect(issueOrigin("WEB-7", store)).toBe("/acme/dashboard");
  });

  it("forgets the oldest once it holds too many", () => {
    const store = memoryStore();
    for (let i = 0; i < 35; i++)
      rememberIssueOrigin(`WEB-${i}`, `/a/${i}`, store);
    expect(issueOrigin("WEB-0", store)).toBeNull();
    expect(issueOrigin("WEB-34", store)).toBe("/a/34");
    // Writing one again makes it the newest.
    rememberIssueOrigin("WEB-5", "/a/5b", store);
    for (let i = 35; i < 60; i++)
      rememberIssueOrigin(`WEB-${i}`, `/a/${i}`, store);
    expect(issueOrigin("WEB-5", store)).toBe("/a/5b");
  });

  it("keeps the history entries it was pushed between", () => {
    const store = memoryStore();
    rememberIssueOrigin("WEB-7", "/acme/dashboard", store, {
      from: "e1",
      at: "e2",
    });
    expect(issueOriginEntry("WEB-7", store)).toEqual({
      href: "/acme/dashboard",
      from: "e1",
      at: "e2",
    });
  });

  it("carries the origin along when stepping to the next issue", () => {
    const store = memoryStore();
    rememberIssueOrigin("WEB-7", "/acme/project/web/list", store, {
      from: "e1",
      at: "e2",
    });
    carryIssueOrigin("WEB-7", "WEB-8", store);
    // Not as the browser's back: the entry before WEB-8 is WEB-7.
    expect(issueOriginEntry("WEB-8", store)).toEqual({
      href: "/acme/project/web/list",
    });
    // …and the navigation it starts doesn't write one of its own.
    expect(takeKeepIssueOrigin()).toBe(true);
    expect(takeKeepIssueOrigin()).toBe(false);
  });

  it("doesn't invent an origin when there is none to carry", () => {
    const store = memoryStore();
    carryIssueOrigin("WEB-7", "WEB-8", store);
    expect(issueOrigin("WEB-8", store)).toBeNull();
  });

  it("copes with storage that isn't there or holds garbage", () => {
    expect(issueOrigin("WEB-7", null)).toBeNull();
    rememberIssueOrigin("WEB-7", "/x", null);
    const store = memoryStore();
    store.setItem("issue-origins", "{not json");
    expect(issueOrigin("WEB-7", store)).toBeNull();
  });
});

describe("originFor", () => {
  it("is the page an issue page was reached from", () => {
    const store = memoryStore();
    expect(
      originFor("/acme/dashboard?range=30d", "/acme/issue/web-7", store),
    ).toBe("/acme/dashboard?range=30d");
  });

  it("leaves the side panel's parameter out", () => {
    const store = memoryStore();
    expect(
      originFor(
        "/acme/project/web/list?status=todo&issue=WEB-7",
        "/acme/issue/web-7",
        store,
      ),
    ).toBe("/acme/project/web/list?status=todo");
  });

  it("writes nothing for pages that aren't an issue", () => {
    expect(
      originFor("/acme/issue/web-7", "/acme/dashboard", memoryStore()),
    ).toBeNull();
  });

  it("writes nothing when staying on the same issue", () => {
    expect(
      originFor(
        "/acme/issue/web-7",
        "/acme/issue/WEB-7?comment=c1",
        memoryStore(),
      ),
    ).toBeNull();
  });

  it("leads from one issue to the next", () => {
    const store = memoryStore();
    rememberIssueOrigin("WEB-7", "/acme/project/web/list", store);
    expect(originFor("/acme/issue/web-7", "/acme/issue/web-9", store)).toBe(
      "/acme/issue/web-7",
    );
  });

  it("doesn't let two issues lead to each other", () => {
    const store = memoryStore();
    rememberIssueOrigin("WEB-7", "/acme/project/web/list", store);
    rememberIssueOrigin("WEB-9", "/acme/issue/web-7", store);
    // A link on WEB-9 back to WEB-7: WEB-7 keeps the list.
    expect(
      originFor("/acme/issue/web-9", "/acme/issue/web-7", store),
    ).toBeNull();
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
