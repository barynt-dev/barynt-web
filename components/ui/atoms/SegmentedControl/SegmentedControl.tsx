"use client";

import { Fragment, useCallback, useEffect, useRef } from "react";
import {
  scrollFade,
  scrollFadeClass,
} from "@/components/ui/atoms/ScrollFade/ScrollFade";
import styles from "./segmentedControl.module.scss";

interface SegmentedItem {
  value: string;
  label?: string;
  icon?: React.ReactNode;
  /** After the label, e.g. a count. */
  trailing?: React.ReactNode;
  /** More for this segment's button — drag handlers, `data-*`, a class. A
   *  key handler that calls `preventDefault` replaces the built-in keys. */
  buttonProps?: React.ButtonHTMLAttributes<HTMLButtonElement> &
    Partial<Record<`data-${string}`, string | boolean | undefined>>;
  /** Shown instead of the segment, e.g. a field renaming it. */
  replacement?: React.ReactNode;
  /** In front of the segment, e.g. a drop slot. */
  before?: React.ReactNode;
}

interface SegmentedControlProps {
  items: SegmentedItem[];
  value: string;
  onChange: (value: string) => void;
  variant?: "primary" | "surface";
  /**
   * Marks the active segment `data-field-nav`, for a caller with its own
   * Up/Down field-roving (e.g. the create-project window). Opt-in and off
   * by default — every other place this renders has no such roving to
   * plug into.
   */
  fieldNav?: boolean;
  /**
   * Fires on Enter/Space on a segment, in addition to the `onChange` that
   * click and Left/Right already trigger — for a caller that wants to
   * treat an explicit keyboard confirm as "done here, move on" (e.g. the
   * create-project window advancing to its next field).
   */
  onConfirm?: () => void;
  /** After the last segment. */
  after?: React.ReactNode;
  /** The segments share the full width, instead of keeping to their words. */
  fill?: boolean;
}

/**
 * A radio group, not a row of independent toggle buttons: exactly one
 * segment is ever "on". Roving tabindex — only the active segment sits in
 * the tab order — so Tab enters and leaves the whole control as a single
 * stop, the same as any native radio group; Left/Right move *and* select
 * within it, wrapping at the ends.
 */
export function SegmentedControl({
  items,
  value,
  onChange,
  variant = "primary",
  fieldNav,
  onConfirm,
  after,
  fill,
}: SegmentedControlProps) {
  const buttonRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const hasActive = items.some((item) => item.value === value);
  const rootRef = useRef<HTMLDivElement>(null);
  // Stable, so the fade's observers are attached once, not on every render.
  const setRoot = useCallback((element: HTMLDivElement | null) => {
    rootRef.current = element;
    return scrollFade(element);
  }, []);

  // Too many segments for the width: the row scrolls sideways. The active one
  // is brought into view — without touching the page's own scroll position.
  useEffect(() => {
    const root = rootRef.current;
    const active =
      buttonRefs.current[items.findIndex((i) => i.value === value)];
    if (!root || !active) return;
    const bounds = root.getBoundingClientRect();
    const box = active.getBoundingClientRect();
    if (box.left < bounds.left) root.scrollLeft -= bounds.left - box.left + 8;
    else if (box.right > bounds.right)
      root.scrollLeft += box.right - bounds.right + 8;
  }, [items, value]);

  return (
    <div
      className={`${styles.root} ${fill ? styles.fill : ""}`}
      role="radiogroup"
    >
      <div ref={setRoot} className={`${styles.track} ${scrollFadeClass}`}>
        {items.map((item, index) => {
          const isActive = value === item.value;
          const iconOnly = !!item.icon && !item.label;
          const tabbable = isActive || (!hasActive && index === 0);
          if (item.replacement)
            return <Fragment key={item.value}>{item.replacement}</Fragment>;
          const extra = item.buttonProps;
          const button = (
            // biome-ignore lint/a11y/useSemanticElements: a labeled/iconed segment, not a native radio's appearance — restyling around a real <input type="radio"> would lose the icon-only variant's layout for free
            <button
              {...extra}
              ref={(el) => {
                buttonRefs.current[index] = el;
              }}
              type="button"
              role="radio"
              aria-checked={isActive}
              tabIndex={tabbable ? 0 : -1}
              className={[
                styles.item,
                iconOnly && styles.iconOnly,
                isActive && styles.active,
                isActive && variant === "surface" && styles.activeSurface,
                extra?.className,
              ]
                .filter(Boolean)
                .join(" ")}
              onClick={() => onChange(item.value)}
              onKeyDown={(e) => {
                extra?.onKeyDown?.(e);
                if (e.defaultPrevented) return;
                if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                  e.preventDefault();
                  const dir = e.key === "ArrowRight" ? 1 : -1;
                  const next = (index + dir + items.length) % items.length;
                  onChange(items[next].value);
                  buttonRefs.current[next]?.focus();
                } else if (e.key === "Enter" || e.key === " ") {
                  onConfirm?.();
                }
              }}
              title={extra?.title ?? item.label}
              aria-label={
                item.icon && item.label && !item.trailing
                  ? item.label
                  : extra?.["aria-label"]
              }
              data-field-nav={(fieldNav && isActive) || undefined}
            >
              {item.icon}
              {/* With an icon, the name can give way to it where room is
                  short (the edit bar's mode switch): the `title` and the
                  `aria-label` keep it. */}
              {item.icon && item.label ? (
                <span data-segment-label>{item.label}</span>
              ) : (
                item.label
              )}
              {item.trailing}
            </button>
          );
          return (
            <Fragment key={item.value}>
              {item.before}
              {button}
            </Fragment>
          );
        })}
        {after}
      </div>
    </div>
  );
}
