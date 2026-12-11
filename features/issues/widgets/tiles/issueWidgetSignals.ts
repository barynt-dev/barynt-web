"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";

/**
 * Commands from the issue's More menu that reach every widget at once.
 *
 * "Collapse all" / "Expand all": one signal every foldable widget listens
 * to — cards (`useCardCollapse`), standard widgets and property groups
 * (`CustomIssueBody`).
 *
 * "Show hidden widgets": widgets with a rule for when they show (only when
 * present, only when empty) show anyway, marked, until it is turned off.
 */
const FOLD = "barynt:issue-fold-all";

export function foldAllIssueWidgets(collapsed: boolean) {
  window.dispatchEvent(new CustomEvent(FOLD, { detail: collapsed }));
}

export function useFoldAll(onFold: (collapsed: boolean) => void) {
  const latest = useRef(onFold);
  latest.current = onFold;
  useEffect(() => {
    const listener = (event: Event) =>
      latest.current((event as CustomEvent<boolean>).detail);
    window.addEventListener(FOLD, listener);
    return () => window.removeEventListener(FOLD, listener);
  }, []);
}

let revealed = false;
const listeners = new Set<() => void>();

export function revealHiddenIssueWidgets(on: boolean) {
  revealed = on;
  for (const listener of listeners) listener();
}

/** Whether hidden widgets show right now. Off on every new page load. */
export function useHiddenWidgetsRevealed() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => revealed,
    () => false,
  );
}
