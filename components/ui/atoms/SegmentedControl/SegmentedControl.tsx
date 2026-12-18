"use client";

import {
  addTransitionType,
  Fragment,
  startTransition,
  useCallback,
  useEffect,
  useLayoutEffect,
  useOptimistic,
  useRef,
} from "react";
import {
  scrollFade,
  scrollFadeClass,
} from "@/components/ui/atoms/ScrollFade/ScrollFade";
import type { SwitchColor } from "@/components/ui/atoms/Switch/Switch";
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
  color?: SwitchColor;
  label?: string;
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
  /** Filled controls shorten labels by default. Long tab lists can scroll. */
  overflow?: "scroll" | "truncate";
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
  value: committedValue,
  onChange,
  color = "primary",
  label,
  fieldNav,
  onConfirm,
  after,
  fill,
  overflow = fill ? "truncate" : "scroll",
}: SegmentedControlProps) {
  // Move immediately, including when a router or server action suspends.
  // Once it settles, the controlled value wins (also for rejected changes).
  const [value, select] = useOptimistic(committedValue);
  function choose(next: string) {
    startTransition(() => {
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        addTransitionType("segment");
      }
      select(next);
      return onChange(next);
    });
  }

  const buttonRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const hasActive = items.some((item) => item.value === value);
  const rootRef = useRef<HTMLDivElement>(null);
  // Stable, so the fade's observers are attached once, not on every render.
  const setRoot = useCallback((element: HTMLDivElement | null) => {
    rootRef.current = element;
    return scrollFade(element);
  }, []);

  const thumbRef = useRef<HTMLSpanElement>(null);
  const previous = useRef<string | null>(null);
  useLayoutEffect(() => {
    const track = thumbRef.current?.parentElement;
    const thumb = thumbRef.current;
    if (!track || !thumb) return;
    const active =
      buttonRefs.current[items.findIndex((item) => item.value === value)];
    if (!active) {
      previous.current = null;
      delete track.dataset.measured;
      return;
    }

    // Integer offsets can push the last rounded edge past the clip boundary.
    // Relative insets preserve subpixels even inside a scaled dialog.
    function place(button: HTMLButtonElement, indicator: HTMLSpanElement) {
      const row = indicator.parentElement?.getBoundingClientRect();
      if (!row?.width) return;
      const box = button.getBoundingClientRect();
      indicator.style.left = `${((box.left - row.left) / row.width) * 100}%`;
      indicator.style.right = `${((row.right - box.right) / row.width) * 100}%`;
    }
    let from = thumb.offsetLeft;
    let width = thumb.offsetWidth;
    // A second selection can interrupt the animation mid-flight.
    if (previous.current !== value && thumb.getAnimations().length) {
      const transform = getComputedStyle(thumb).transform;
      if (transform !== "none") {
        const matrix = new DOMMatrixReadOnly(transform);
        from += matrix.e;
        width *= matrix.a;
      }
      for (const animation of thumb.getAnimations()) animation.cancel();
    }
    place(active, thumb);
    track.dataset.measured = "";
    if (
      previous.current !== null &&
      previous.current !== value &&
      width &&
      active.offsetWidth &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      const dx = from - active.offsetLeft;
      const scale = width / active.offsetWidth;
      thumb.animate(
        [
          { transform: `translateX(${dx}px) scaleX(${scale})` },
          {
            transform: `translateX(${dx * 0.4}px) scaleX(${scale * 0.4 + 0.68})`,
            offset: 0.32,
          },
          { transform: "translateX(0px) scaleX(1)" },
        ],
        { duration: 340, easing: "cubic-bezier(0.34, 1, 0.64, 1)" },
      );
    }
    previous.current = value;
    const observer = new ResizeObserver(() => place(active, thumb));
    for (const child of track.children) {
      if (child !== thumb) observer.observe(child);
    }
    return () => observer.disconnect();
  }, [items, value]);

  // Too many segments for the width: the row scrolls sideways. The active one
  // is brought into view — without touching the page's own scroll position.
  useEffect(() => {
    const root = rootRef.current;
    const active =
      buttonRefs.current[items.findIndex((i) => i.value === value)];
    if (!root || !active || overflow === "truncate") return;
    const bounds = root.getBoundingClientRect();
    const box = active.getBoundingClientRect();
    if (box.left < bounds.left) root.scrollLeft -= bounds.left - box.left + 8;
    else if (box.right > bounds.right)
      root.scrollLeft += box.right - bounds.right + 8;
  }, [items, value, overflow]);

  return (
    <div
      className={`${styles.root} ${fill ? styles.fill : ""}`}
      role="radiogroup"
      aria-label={label}
      data-color={color}
      data-overflow={overflow}
    >
      <div
        ref={overflow === "scroll" ? setRoot : rootRef}
        className={`${styles.viewport} ${overflow === "scroll" ? scrollFadeClass : ""}`}
      >
        <div className={styles.track}>
          <span aria-hidden="true" ref={thumbRef} className={styles.thumb} />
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
                  extra?.className,
                ]
                  .filter(Boolean)
                  .join(" ")}
                onClick={() => choose(item.value)}
                onKeyDown={(e) => {
                  extra?.onKeyDown?.(e);
                  if (e.defaultPrevented) return;
                  if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                    e.preventDefault();
                    const dir = e.key === "ArrowRight" ? 1 : -1;
                    const next = (index + dir + items.length) % items.length;
                    choose(items[next].value);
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
                {item.label && (item.icon || overflow === "truncate") ? (
                  <span
                    className={styles.label}
                    data-segment-label={item.icon ? "" : undefined}
                  >
                    {item.label}
                  </span>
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
    </div>
  );
}
