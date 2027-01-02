"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { usePathname } from "@/i18n/navigation";
import {
  type Arrival,
  carriedOrigin,
  expectIssueOrigin,
  isNative,
  issueOnPage,
  issueOrigin,
  originFor,
  rememberIssueOrigin,
  replacedOrigin,
  takeExpectedOrigin,
} from "./issue-origin";

/** Fired once the issue page's entry is known (`detail.entry`). */
export const ISSUE_ORIGIN_EVENT = "barynt:issue-origin";

export interface IssueOriginEventDetail {
  entry: string;
}

const STAMP = "__baryntEntry";
let counter = 0;

type State = Record<string, unknown> | null;

const stampOf = (state: unknown) => {
  const stamp = (state as State)?.[STAMP];
  return typeof stamp === "string" ? stamp : undefined;
};

/** How the last history change happened, until the tracker reads it. */
let lastStep: "push" | "replace" | null = null;

/**
 * The history entry's own id. Next.js writes a fresh state object on every
 * commit (and a refresh), so the wrapped `replaceState` below carries the id
 * over while the page stays the same.
 */
function entryStamp(): string {
  const found = stampOf(window.history.state);
  if (found) return found;
  counter += 1;
  const id = `${Date.now().toString(36)}-${counter}`;
  window.history.replaceState(
    { ...(window.history.state ?? {}), [STAMP]: id },
    "",
  );
  return id;
}

const MAX_ARRIVALS = 100;

/** Watches `pushState`/`replaceState`: a push is a new entry the browser can
 *  step back from; a replace to another page is a new page on the same entry. */
function watchHistory() {
  const push = window.history.pushState;
  const replace = window.history.replaceState;
  const wrappedPush: History["pushState"] = function pushState(
    data,
    unused,
    url,
  ) {
    lastStep = "push";
    return push.call(window.history, data, unused, url);
  };
  window.history.pushState = wrappedPush;
  const wrappedReplace: History["replaceState"] = function replaceState(
    data,
    unused,
    url,
  ) {
    const stamp = stampOf(window.history.state);
    const next = url
      ? new URL(url, window.location.href).pathname
      : window.location.pathname;
    let state = data;
    if (next === window.location.pathname) {
      // Same page (a refresh, a changed query): keep the entry's id.
      if (stamp && !stampOf(data)) state = { ...(data ?? {}), [STAMP]: stamp };
    } else {
      lastStep = "replace";
    }
    return replace.call(window.history, state, unused, url);
  };
  window.history.replaceState = wrappedReplace;
  // Only ours, and only while still on top: Next.js wraps these too, and
  // whatever wrapped them after us must not lose its wrapper (BARY-352).
  return () => {
    if (window.history.pushState === wrappedPush)
      window.history.pushState = push;
    if (window.history.replaceState === wrappedReplace)
      window.history.replaceState = replace;
  };
}

/**
 * Remembers, for every issue page reached, the page it was reached from
 * (BARY-347): a dashboard widget, the list, the inbox, the search, a link in
 * a comment or another issue, all the same way. A step back (the browser)
 * finds its entry's origin where it left it; prev/next and the back arrow
 * say beforehand what the next page's origin is (`expectIssueOrigin`).
 */
export function IssueOriginTracker() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const previous = useRef<{
    href: string;
    entry: string;
    url: string;
  } | null>(null);
  /** The entry a back/forward went to ("?" when it carries no stamp). */
  const popped = useRef<string | null>(null);
  /** How each entry of this visit was reached: a push from which page. */
  const arrivals = useRef(new Map<string, Arrival>());

  useEffect(() => {
    const onPop = (event: PopStateEvent) => {
      const stamp = stampOf(event.state);
      const url = `${window.location.pathname}${window.location.search}`;
      const before = previous.current;
      // To an entry with the same address (the list before and after a
      // closed panel): nothing re-renders, so the tracker's effect won't run
      // for it — just move over to that entry here.
      if (before && before.url === url) {
        if (stamp) previous.current = { ...before, entry: stamp };
        return;
      }
      popped.current = stamp ?? "?";
    };
    window.addEventListener("popstate", onPop);
    const unwatch = watchHistory();
    return () => {
      window.removeEventListener("popstate", onPop);
      unwatch();
    };
  }, []);

  useEffect(() => {
    const query = searchParams.toString();
    const href = `${pathname}${query ? `?${query}` : ""}`;
    const entry = entryStamp();
    const step = lastStep;
    lastStep = null;
    const pop =
      popped.current !== null &&
      (popped.current === entry || popped.current === "?");
    popped.current = null;
    const before = previous.current;
    previous.current = {
      href,
      entry,
      url: `${window.location.pathname}${window.location.search}`,
    };
    if (
      !pop &&
      before &&
      entry !== before.entry &&
      !arrivals.current.has(entry)
    ) {
      arrivals.current.set(entry, { from: before.href, step });
      // As many as the remembered origins (BARY-352): a long session
      // doesn't collect entries nobody can step back to any more.
      if (arrivals.current.size > MAX_ARRIVALS) {
        const oldest = arrivals.current.keys().next().value;
        if (oldest !== undefined) arrivals.current.delete(oldest);
      }
    }
    const issue = issueOnPage(href);
    const expected = takeExpectedOrigin(issue);
    if (!issue) return;
    const announce = () => {
      window.dispatchEvent(
        new CustomEvent<IssueOriginEventDetail>(ISSUE_ORIGIN_EVENT, {
          detail: { entry },
        }),
      );
    };
    // Back or forward to an entry, a reload: it keeps what it had.
    if (pop || issueOrigin(entry, issue) || !before) {
      announce();
      return;
    }
    if (expected) {
      if (expected.origin) rememberIssueOrigin(entry, issue, expected.origin);
      announce();
      return;
    }
    const origin = originFor(before.href, href);
    if (origin)
      rememberIssueOrigin(entry, issue, {
        href: origin.href,
        fromEntry: before.entry,
        native: isNative(step, entry, before.entry, origin, arrivals.current),
      });
    announce();
  }, [pathname, searchParams]);

  return null;
}

/** The entry the browser is on, once the tracker has stamped it. */
export function currentEntry(): string | undefined {
  return stampOf(window.history.state);
}

/**
 * Stepping from the page of `from` to the page of `to` without a way back
 * of its own (prev/next, a moved or cloned issue): `to` leads where `from`
 * led, never to itself.
 */
export function carryIssueOrigin(
  from: string,
  to: string,
  { inPlace = false }: { inPlace?: boolean } = {},
) {
  const origin = issueOrigin(currentEntry(), from);
  expectIssueOrigin(
    to,
    inPlace ? replacedOrigin(origin, to) : carriedOrigin(origin, to),
  );
}
