"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { usePathname } from "@/i18n/navigation";
import {
  carriedOrigin,
  expectIssueOrigin,
  issueOnPage,
  issueOrigin,
  originFor,
  rememberIssueOrigin,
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

/** Watches `pushState`/`replaceState`: a push is a new entry the browser can
 *  step back from; a replace to another page is a new page on the same entry. */
function watchHistory() {
  const push = window.history.pushState;
  const replace = window.history.replaceState;
  window.history.pushState = function pushState(data, unused, url) {
    lastStep = "push";
    return push.call(window.history, data, unused, url);
  };
  window.history.replaceState = function replaceState(data, unused, url) {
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
  return () => {
    window.history.pushState = push;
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
  const previous = useRef<{ href: string; entry: string } | null>(null);
  const popped = useRef(false);

  useEffect(() => {
    const onPop = () => {
      popped.current = true;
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
    const pop = popped.current;
    popped.current = false;
    const before = previous.current;
    previous.current = { href, entry };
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
        // The entry before is the origin itself only after a push from it
        // (not a replace, and not from the panel, whose own address the
        // browser's back would bring back open).
        native: step === "push" && entry !== before.entry && !origin.panel,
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
export function carryIssueOrigin(from: string, to: string) {
  const origin = issueOrigin(currentEntry(), from);
  expectIssueOrigin(to, carriedOrigin(origin, to));
}
