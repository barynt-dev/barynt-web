"use client";

import {
  scrollFade,
  scrollFadeClass,
} from "@/components/ui/atoms/ScrollFade/ScrollFade";
import { Link } from "@/i18n/navigation";
import styles from "./tabs.module.scss";

interface TabsProps {
  /** Where the active indicator sits. `top` hangs it off a divider above
   *  the tabs — e.g. tabs sitting in a header right under its top border. */
  indicator?: "top" | "bottom";
  /** Names the set of tabs for assistive tech. */
  label: string;
  className?: string;
  children: React.ReactNode;
}

/**
 * Material-style primary tabs: a row of links, the active one marked by a
 * short bar against the divider (`indicator`). Scrolls sideways when the
 * tabs don't fit: an edge with more tabs behind it fades (`scrollFade`), and
 * the active tab is brought into view (BARY-200). Domain-agnostic — callers
 * pass `Tab`s.
 */
export function Tabs({
  indicator = "bottom",
  label,
  className,
  children,
}: TabsProps) {
  return (
    <nav
      ref={tabRow}
      className={[scrollFadeClass, styles.tabs, className]
        .filter(Boolean)
        .join(" ")}
      data-indicator={indicator}
      aria-label={label}
    >
      {children}
    </nav>
  );
}

/**
 * Keeps a tab row's edges faded (`scrollFade`) and its active tab in view:
 * when another tab becomes active, and when the row's content changes size
 * (a font or a count arriving late). Only the row scrolls, never the page.
 */
function tabRow(row: HTMLElement | null) {
  if (!row || typeof ResizeObserver === "undefined") return;
  const unfade = scrollFade(row);
  let shown: Element | null = null;
  const showActive = (force: boolean) => {
    const active = row.querySelector(":scope > [data-active]");
    if (!active) return;
    if (!force && active !== shown) return;
    shown = active;
    const bounds = row.getBoundingClientRect();
    const box = active.getBoundingClientRect();
    const margin = 24;
    if (box.left < bounds.left)
      row.scrollLeft -= bounds.left - box.left + margin;
    else if (box.right > bounds.right)
      row.scrollLeft += box.right - bounds.right + margin;
  };
  const resize = new ResizeObserver(() => showActive(false));
  const watch = () => {
    resize.disconnect();
    resize.observe(row);
    for (const tab of row.children) resize.observe(tab);
    const active = row.querySelector(":scope > [data-active]");
    if (active && active !== shown) showActive(true);
  };
  // Another tab became active, or tabs came and went.
  const mutation = new MutationObserver(watch);
  mutation.observe(row, {
    childList: true,
    subtree: true,
    attributeFilter: ["data-active"],
  });
  watch();
  return () => {
    unfade?.();
    mutation.disconnect();
    resize.disconnect();
  };
}

interface TabProps
  extends Omit<React.HTMLAttributes<HTMLDivElement>, "children"> {
  /** Where the tab leads. Without one the tab is a button that calls
   *  `onSelect` instead — tabs inside a window, switching what it shows. */
  href?: string;
  onSelect?: () => void;
  active?: boolean;
  icon?: React.ReactNode;
  /** Independent button over the icon, outside the stretched link. */
  iconAction?: React.ReactNode;
  /** After the label, outside the link — e.g. a menu button. Sits above the
   *  link, which otherwise covers the whole tab. */
  trailing?: React.ReactNode;
  /** Right-click on the tab's link. */
  onLinkContextMenu?: React.MouseEventHandler<HTMLAnchorElement>;
  children: React.ReactNode;
}

/** One tab: a link (or, without `href`, a button) over the whole tab, plus an
 *  optional trailing control. */
export function Tab({
  href,
  onSelect,
  active = false,
  icon,
  iconAction,
  trailing,
  onLinkContextMenu,
  className,
  children,
  ...rest
}: TabProps) {
  return (
    <div
      className={[styles.tab, className].filter(Boolean).join(" ")}
      data-active={active || undefined}
      {...rest}
    >
      {href !== undefined ? (
        <Link
          href={href}
          className={styles.link}
          aria-current={active ? "page" : undefined}
          onContextMenu={onLinkContextMenu}
        >
          {icon && <span className={styles.icon}>{icon}</span>}
          <span className={styles.label}>{children}</span>
        </Link>
      ) : (
        <button
          type="button"
          className={styles.link}
          aria-current={active ? "true" : undefined}
          onClick={onSelect}
        >
          {icon && <span className={styles.icon}>{icon}</span>}
          <span className={styles.label}>{children}</span>
        </button>
      )}
      {iconAction && <span className={styles.iconAction}>{iconAction}</span>}
      {trailing && <span className={styles.trailing}>{trailing}</span>}
    </div>
  );
}
