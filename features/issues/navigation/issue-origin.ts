// Where an issue page was opened from, so its back arrow returns to the view
// that led there (dashboard, list or board with its filters, inbox, another
// issue) instead of always to the project's board (BARY-347).
//
// Kept per history entry, not per issue: the same issue opened twice (from
// the list, later from the dashboard) has two entries with an origin each,
// a bookmark or a typed address gets none, and a chain of issues can't loop
// because each step only ever points at an entry that came before it.
// `IssueOriginTracker` writes it; the openers don't each have to.

const KEY = "issue-origins";
/** History entries remembered; the oldest go first. */
const MAX = 100;

type Store = Pick<Storage, "getItem" | "setItem">;

export interface IssueOrigin {
  /** Locale-less path with its query, ready for the router. */
  href: string;
  /** The history entry that path was on, to carry its own origin along. */
  fromEntry?: string;
  /** The entry before this one is exactly `href` (it was pushed from
   *  there): "back" can be the browser's own, with scroll position. */
  native?: boolean;
}

interface Entry extends IssueOrigin {
  issue: string;
}

type Entries = Record<string, Entry>;

function defaultStore(): Store | null {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    // Storage blocked or not there (server, private window).
    return null;
  }
}

function read(store: Store | null): Entries {
  try {
    const raw = store?.getItem(KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Entries)
      : {};
  } catch {
    return {};
  }
}

/** Remembers that the issue page on history entry `entry` came from `origin`. */
export function rememberIssueOrigin(
  entry: string,
  issue: string,
  origin: IssueOrigin,
  store: Store | null = defaultStore(),
) {
  try {
    const entries = read(store);
    delete entries[entry];
    entries[entry] = { issue: issue.toUpperCase(), ...origin };
    const keys = Object.keys(entries);
    for (const key of keys.slice(0, Math.max(0, keys.length - MAX)))
      delete entries[key];
    store?.setItem(KEY, JSON.stringify(entries));
  } catch {
    // Not remembered: the back arrow then falls back to the project.
  }
}

/** Where the issue page on `entry` came from, if it shows `issue`. */
export function issueOrigin(
  entry: string | undefined,
  issue: string,
  store: Store | null = defaultStore(),
): IssueOrigin | null {
  if (!entry) return null;
  const found = read(store)[entry];
  if (!found || !isLocalPath(found.href)) return null;
  if (found.issue !== issue.toUpperCase()) return null;
  const { issue: _, ...origin } = found;
  return origin;
}

/** The origin of whatever page sat on `entry`. */
function originOfEntry(entry: string | undefined, store: Store | null) {
  if (!entry) return null;
  const found = read(store)[entry];
  return found && isLocalPath(found.href) ? found : null;
}

/** A path on this site — what a remembered origin may lead back to; the
 *  store is the browser's and could hold anything (BARY-352). */
export function isLocalPath(href: unknown): href is string {
  return (
    typeof href === "string" &&
    href.startsWith("/") &&
    !href.startsWith("//") &&
    !href.startsWith("/\\")
  );
}

/**
 * The origin an issue page reached without a browser step of its own gets
 * from `origin`: the same place, but never as the browser's back, and never
 * the issue itself (list → 7 → 8 → previous: 7 leads to the list, not to 7).
 */
export function carriedOrigin(
  origin: IssueOrigin | null,
  to: string,
  store: Store | null = defaultStore(),
): IssueOrigin | null {
  let current = origin;
  const seen = new Set<string>();
  while (current && issueOnPage(current.href) === to.toUpperCase()) {
    if (!current.fromEntry || seen.has(current.fromEntry)) return null;
    seen.add(current.fromEntry);
    current = originOfEntry(current.fromEntry, store);
  }
  return current ? { href: current.href, fromEntry: current.fromEntry } : null;
}

/**
 * The same as `carriedOrigin`, for a page that takes the place of the one
 * `origin` belongs to on the same history entry (prev/next replace the
 * page): the entry before is still the one it was, so the browser's back
 * stays the way back — as long as the origin itself is kept, not walked
 * past (list → 7 → 8, previous from 8: 7's entry is behind, not the list).
 */
export function replacedOrigin(
  origin: IssueOrigin | null,
  to: string,
  store: Store | null = defaultStore(),
): IssueOrigin | null {
  const carried = carriedOrigin(origin, to, store);
  if (
    carried &&
    origin?.native &&
    carried.href === origin.href &&
    carried.fromEntry === origin.fromEntry
  )
    return { ...carried, native: true };
  return carried;
}

/** The origin of the page `origin` leads to, for stepping back to it
 *  without the browser (it's an issue page with a way back of its own). */
export function originBehind(
  origin: IssueOrigin,
  store: Store | null = defaultStore(),
): IssueOrigin | null {
  const issue = issueOnPage(origin.href);
  if (!issue) return null;
  const behind = originOfEntry(origin.fromEntry, store);
  return behind && behind.issue === issue
    ? carriedOrigin(behind, issue, store)
    : null;
}

// ── How the entry before was reached ─────────────────────────────────────

export interface Arrival {
  /** The page the entry was reached from. */
  from: string;
  step: "push" | "replace" | null;
}

/**
 * Whether the entry before this one is the origin itself, so the back arrow
 * can be the browser's own back (scroll position and all):
 * - after a push from the origin — but not from the panel, whose own
 *   address the browser's back would bring back open;
 * - after the panel's entry was replaced by the full page ("Open full
 *   page"), when that panel had been pushed from the very view it sat over.
 */
export function isNative(
  step: Arrival["step"],
  entry: string,
  beforeEntry: string,
  origin: { href: string; panel: boolean },
  arrivals: Map<string, Arrival>,
): boolean {
  if (entry === beforeEntry) return false;
  if (step === "push") return !origin.panel;
  if (step === "replace" && origin.panel) {
    const panel = arrivals.get(beforeEntry);
    return panel?.step === "push" && panel.from === origin.href;
  }
  return false;
}

// ── What the next navigation already knows ───────────────────────────────

interface Pending {
  issue: string;
  origin: IssueOrigin | null;
}

let pending: Pending | null = null;

/** The next navigation, to the page of `issue`, gets `origin` (or none)
 *  instead of the page it came from: prev/next, a moved issue, the back
 *  arrow stepping to an issue, a tab switched to. */
export function expectIssueOrigin(issue: string, origin: IssueOrigin | null) {
  pending = { issue: issue.toUpperCase(), origin };
}

/** Reads and clears what `expectIssueOrigin` said — if it was about
 *  `issue`; a navigation that went elsewhere drops it. */
export function takeExpectedOrigin(issue: string | null): Pending | null {
  const found = pending;
  pending = null;
  return found && issue && found.issue === issue.toUpperCase() ? found : null;
}

// ── Reading addresses ────────────────────────────────────────────────────

/** `PREFIX-123` — what an issue reference from a document must look like
 *  before it goes into an address (BARY-352). */
export function isIssueRef(value: string): boolean {
  return /^[A-Za-z0-9]+-\d+$/.test(value);
}

const ISSUE_PAGE = /^\/[^/]+\/issue\/([^/?#]+)/;

/** The issue a locale-less path shows as a page, upper-cased, or `null`. */
export function issueOnPage(href: string): string | null {
  const match = ISSUE_PAGE.exec(href);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]).toUpperCase();
  } catch {
    // A broken "%" escape: not an address of ours.
    return null;
  }
}

/** What a navigation from `from` to the page of `to` leaves as its origin,
 *  or `null` when there is none (not an issue page, the same issue). */
export function originFor(
  from: string,
  to: string,
): { href: string; panel: boolean } | null {
  const toIssue = issueOnPage(to);
  if (!toIssue || issueOnPage(from) === toIssue) return null;
  // The panel over a view is the view.
  const url = new URL(from, "http://x");
  const panel = url.searchParams.has("issue");
  url.searchParams.delete("issue");
  const query = url.searchParams.toString();
  return { href: `${url.pathname}${query ? `?${query}` : ""}`, panel };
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
