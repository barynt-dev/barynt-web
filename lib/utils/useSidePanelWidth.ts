"use client";

import { useSyncExternalStore } from "react";

/**
 * One width for what stands on the left beside the page: the add-widget
 * panel and a widget's settings. Dragging either one's edge sets it for
 * both, and it is kept in the browser, so they open as wide as last time.
 */
const KEY = "barynt:side-panel-width";
const START = 420;
const MIN = 320;
const MAX = 760;

let width: number | null = null;
const listeners = new Set<() => void>();

/** Within what the panel can be and the window spares. */
export function clampSidePanelWidth(next: number) {
  const roomy = typeof window === "undefined" ? MAX : window.innerWidth - 64;
  return Math.round(Math.min(Math.max(next, MIN), Math.min(MAX, roomy)));
}

function read() {
  if (width === null) {
    let stored = Number.NaN;
    try {
      stored = Number(localStorage.getItem(KEY));
    } catch {
      // Storage switched off: the start width it is.
    }
    width = stored >= MIN ? stored : START;
  }
  return width;
}

function setSidePanelWidth(next: number) {
  width = clampSidePanelWidth(next);
  try {
    localStorage.setItem(KEY, String(width));
  } catch {
    // Kept for this visit only.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The shared width in px, and how to change it. */
export function useSidePanelWidth() {
  const current = useSyncExternalStore(subscribe, read, () => START);
  return [current, setSidePanelWidth] as const;
}

export const SIDE_PANEL_WIDTH = { min: MIN, max: MAX } as const;
