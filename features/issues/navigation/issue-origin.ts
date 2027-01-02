// Where an issue was opened from, so the issue page's back arrow returns to
// the view that led there (dashboard, list, board with its filters, inbox,
// another issue) instead of always to the project's board (BARY-347).
//
// Kept for the browser session only, one entry per issue, so a chain
// A → B → back → A still knows where A came from. `IssueOriginTracker`
// fills it from every navigation; the openers don't each have to.

const KEY = "issue-origins";
/** Enough for any chain a person clicks through; the oldest go first. */
const MAX = 30;

type Store = Pick<Storage, "getItem" | "setItem">;

export interface IssueOrigin {
  /** Locale-less path with its query, ready for the router. */
  href: string;
  /** History entry the issue page was pushed from (`entryStamp`), and the
   *  issue page's own entry: while the page still sits on that entry, the
   *  entry before it is the origin, and "back" can be the browser's own
   *  (scroll position and state come back with it). */
  from?: string;
  at?: string;
}

type Origins = Record<string, IssueOrigin>;

function defaultStore(): Store | null {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    // Storage blocked or not there (server, private window).
    return null;
  }
}

const norm = (identifier: string) => identifier.toUpperCase();

function read(store: Store | null): Origins {
  try {
    const raw = store?.getItem(KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Origins)
      : {};
  } catch {
    return {};
  }
}

/** Remembers that `identifier` was opened from `href`. */
export function rememberIssueOrigin(
  identifier: string,
  href: string,
  store: Store | null = defaultStore(),
  entries: Pick<IssueOrigin, "from" | "at"> = {},
) {
  try {
    const origins = read(store);
    const id = norm(identifier);
    delete origins[id];
    origins[id] = { href, ...entries };
    const keys = Object.keys(origins);
    for (const key of keys.slice(0, Math.max(0, keys.length - MAX)))
      delete origins[key];
    store?.setItem(KEY, JSON.stringify(origins));
  } catch {
    // Not remembered: the back arrow then falls back to the project.
  }
}

/** Where `identifier` was opened from, or `null` if that isn't known. */
export function issueOriginEntry(
  identifier: string,
  store: Store | null = defaultStore(),
): IssueOrigin | null {
  const origin = read(store)[norm(identifier)];
  return origin && typeof origin.href === "string" ? origin : null;
}

/** The origin's path alone. */
export function issueOrigin(
  identifier: string,
  store: Store | null = defaultStore(),
): string | null {
  return issueOriginEntry(identifier, store)?.href ?? null;
}

/**
 * Stepping from one issue to the next (prev/next on the page, the moved
 * issue under its new reference) keeps the same origin: the list you
 * started from is still where "back" should lead. Not as the browser's
 * back, though: the entry before the next one is this issue.
 */
export function carryIssueOrigin(
  from: string,
  to: string,
  store: Store | null = defaultStore(),
) {
  const href = issueOrigin(from, store);
  keepNextIssueOrigin();
  if (href) rememberIssueOrigin(to, href, store);
}

// ── What the next navigation means ────────────────────────────────────────

let keepNext = false;

/** The next navigation must not write an origin: it goes back (the arrow,
 *  the browser) or carries one along already. */
export function keepNextIssueOrigin() {
  keepNext = true;
}

/** Reads and clears the flag set by `keepNextIssueOrigin`. */
export function takeKeepIssueOrigin(): boolean {
  const keep = keepNext;
  keepNext = false;
  return keep;
}

// ── Reading addresses ────────────────────────────────────────────────────

const ISSUE_PAGE = /^\/[^/]+\/issue\/([^/?#]+)/;

/** The issue a locale-less path shows as a page, upper-cased, or `null`. */
export function issueOnPage(href: string): string | null {
  const match = ISSUE_PAGE.exec(href);
  return match ? decodeURIComponent(match[1]).toUpperCase() : null;
}

/** The origin a navigation from `from` to the page of `to` leaves behind,
 *  or `null` when it shouldn't touch the one `to` has. */
export function originFor(
  from: string,
  to: string,
  store: Store | null = defaultStore(),
): string | null {
  const toIssue = issueOnPage(to);
  if (!toIssue) return null;
  const fromIssue = issueOnPage(from);
  // A reload or another tab of the same page.
  if (fromIssue === toIssue) return null;
  // Going forward to an issue you came from (A → B, then a link on B back
  // to A) would make A lead to B and B to A forever: A keeps its own.
  if (fromIssue && issueOnPage(issueOrigin(fromIssue, store) ?? "") === toIssue)
    return null;
  // The panel over a view is the view.
  const url = new URL(from, "http://x");
  url.searchParams.delete("issue");
  const query = url.searchParams.toString();
  return `${url.pathname}${query ? `?${query}` : ""}`;
}

/** What the back arrow names. */
export type OriginPlace =
  | { kind: "dashboard" | "inbox" | "board" | "list" | "myIssues" | "view" }
  | { kind: "issue"; ref: string }
  | { kind: "other" };

export function originPlace(href: string): OriginPlace {
  const issue = issueOnPage(href);
  if (issue) return { kind: "issue", ref: issue };
  const path = new URL(href, "http://x").pathname.replace(/\/$/, "");
  const rest = path.split("/").slice(2); // without the workspace
  const inProject = rest[0] === "project";
  const tail = inProject ? rest.slice(2) : rest;
  if (inProject) {
    if (tail.length === 0) return { kind: "board" };
    if (tail[0] === "list") return { kind: "list" };
    if (tail[0] === "overview") return { kind: "dashboard" };
    if (tail[0] === "view") return { kind: "view" };
    return { kind: "other" };
  }
  switch (tail[0]) {
    case "dashboard":
      return { kind: "dashboard" };
    case "inbox":
      return { kind: "inbox" };
    case "issues":
      return { kind: tail[1] === "list" ? "list" : "board" };
    case "my":
      return { kind: "myIssues" };
    case "view":
      return { kind: "view" };
    default:
      return { kind: "other" };
  }
}
