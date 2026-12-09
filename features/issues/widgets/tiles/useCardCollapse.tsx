"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import styles from "../../detail/issueDetail.module.scss";
import { useFoldAll } from "./issueWidgetSignals";

/**
 * A card widget that can fold its content away behind its head. The head
 * toggles it — the chevron, or a click anywhere on it that isn't another
 * control; any other control there (add, edit) opens the card first, as
 * what it does would be hidden. The folding itself is CSS: everything after
 * the head goes (`[data-collapsed]`). A card with nothing in it has nothing
 * to fold: no chevron, and the head is just a head.
 */
export function useCardCollapse(foldable = true) {
  const t = useTranslations("issueWidgets");
  const [collapsed, setCollapsed] = useState(false);
  // "Collapse all" / "Expand all" from the More menu.
  useFoldAll(setCollapsed);

  const head = foldable && {
    onClickCapture(event: React.MouseEvent<HTMLElement>) {
      const target = event.target;
      // A picker's popup is rendered elsewhere, but its clicks bubble here. In
      // the capture phase: a trigger may stop the click from bubbling.
      if (!(target instanceof Element) || !event.currentTarget.contains(target))
        return;
      const control = target.closest("button, a, input, select, textarea");
      if (control && event.currentTarget.contains(control)) {
        if (control.hasAttribute("data-card-toggle")) setCollapsed((on) => !on);
        else setCollapsed(false);
      } else setCollapsed((on) => !on);
    },
  };

  const toggle = foldable && (
    <button
      type="button"
      className={styles.cardToggle}
      data-card-toggle
      aria-expanded={!collapsed}
      aria-label={t(collapsed ? "cardExpand" : "cardCollapse")}
      title={t(collapsed ? "cardExpand" : "cardCollapse")}
    >
      <Icon icon="lucide:chevron-down" width={16} aria-hidden="true" />
    </button>
  );

  return {
    /** For the card's section. */
    section: {
      "data-collapsed": (foldable && collapsed) || undefined,
      "data-foldable": foldable || undefined,
    },
    head: head || {},
    toggle,
  };
}
