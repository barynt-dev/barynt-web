"use client";

import { type RefObject, useEffect } from "react";

/**
 * A panel on the left that the expanded issue window makes room for: while
 * it is open, `<html>` carries `data-side-space` and `--side-space` (its
 * width), and the window moves right beside it instead of under it
 * (`dockContext.module.scss`, `issueDetail.module.scss`). Without an
 * expanded window nothing reads them.
 */
export function useSideSpace(
  ref: RefObject<HTMLElement | null>,
  active: boolean,
) {
  useEffect(() => {
    const element = ref.current;
    if (!active || !element) return;
    const root = document.documentElement;
    const holder = {
      measure: () =>
        root.style.setProperty("--side-space", `${element.offsetWidth}px`),
    };
    sideHolders.push(holder);
    holder.measure();
    root.dataset.sideSpace = "";
    // It follows the panel as it is dragged wider or narrower — while it is
    // the latest one.
    const observer = new ResizeObserver(() => {
      if (sideHolders.at(-1) === holder) holder.measure();
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      sideHolders.splice(sideHolders.indexOf(holder), 1);
      // Another panel still on the left (the add-widget panel when the
      // settings it gave way to close) keeps the room, at its width.
      const previous = sideHolders.at(-1);
      if (previous) return previous.measure();
      // A frame later, and only if nothing took over: one panel swapped for
      // another (a widget's settings for the next) keeps the room, so the
      // page neither reflows nor loses its scroll on the way.
      requestAnimationFrame(() => {
        if (sideHolders.length) return;
        delete root.dataset.sideSpace;
        root.style.removeProperty("--side-space");
      });
    };
  }, [ref, active]);
}

/** Everything holding the room on the left, the latest last. */
const sideHolders: { measure: () => void }[] = [];

/**
 * The same for a sheet from below (`--bottom-space`, `data-bottom-space`):
 * the issue's page keeps what it covers free, so its end can scroll into
 * sight above it (`appShell.module.scss`).
 */
export function useBottomSpace(
  ref: RefObject<HTMLElement | null>,
  active: boolean,
) {
  useEffect(() => {
    const element = ref.current;
    if (!active || !element) return;
    const root = document.documentElement;
    const measure = () =>
      root.style.setProperty("--bottom-space", `${element.offsetHeight}px`);
    measure();
    root.dataset.bottomSpace = "";
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      observer.disconnect();
      delete root.dataset.bottomSpace;
      root.style.removeProperty("--bottom-space");
    };
  }, [ref, active]);
}
