"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { usePathname } from "@/i18n/navigation";
import {
  issueOnPage,
  originFor,
  rememberIssueOrigin,
  takeKeepIssueOrigin,
} from "./issue-origin";

/** Fired after an origin was written, for the issue page already showing. */
export const ISSUE_ORIGIN_EVENT = "barynt:issue-origin";

const STAMP = "__baryntEntry";
let counter = 0;

/**
 * The current history entry's own id, set on first sight. Lets the issue
 * page tell whether the entry before it is still the one it was opened from
 * (then "back" is the browser's own, with its scroll position).
 */
export function entryStamp(): string {
  const state = (window.history.state ?? {}) as Record<string, unknown>;
  const stamp = state[STAMP];
  if (typeof stamp === "string") return stamp;
  counter += 1;
  const id = `${Date.now().toString(36)}-${counter}`;
  window.history.replaceState({ ...state, [STAMP]: id }, "");
  return id;
}

/**
 * Remembers, for every issue page reached, the page it was reached from
 * (BARY-347): a dashboard widget, the list, the inbox, the search, a link
 * in a comment or another issue, all the same way. Going back (the arrow,
 * the browser) and stepping to the next issue don't write.
 */
export function IssueOriginTracker() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const previous = useRef<{
    href: string;
    entry: string;
    length: number;
  } | null>(null);
  const popped = useRef(false);

  useEffect(() => {
    const onPop = () => {
      popped.current = true;
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    const query = searchParams.toString();
    const href = `${pathname}${query ? `?${query}` : ""}`;
    const entry = entryStamp();
    const length = window.history.length;
    const keep = takeKeepIssueOrigin();
    const pop = popped.current;
    popped.current = false;
    const before = previous.current;
    previous.current = { href, entry, length };
    if (!before || keep || pop || before.href === href) return;
    const origin = originFor(before.href, href);
    const issue = issueOnPage(href);
    if (!origin || !issue) return;
    // Only a push from the last entry grows the history: then the entry
    // before this one is the origin. A replace (the panel's hop to the page
    // on a phone) leaves it to the arrow's own navigation.
    const pushed = entry !== before.entry && length > before.length;
    rememberIssueOrigin(
      issue,
      origin,
      undefined,
      pushed ? { from: before.entry, at: entry } : {},
    );
    window.dispatchEvent(new CustomEvent(ISSUE_ORIGIN_EVENT));
  }, [pathname, searchParams]);

  return null;
}
