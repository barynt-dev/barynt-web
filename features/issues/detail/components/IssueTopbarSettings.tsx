"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { SegmentedControl } from "@/components/ui/atoms/SegmentedControl/SegmentedControl";
import { Switch } from "@/components/ui/atoms/Switch/Switch";
import {
  addTopbarDivider,
  DEFAULT_TOPBAR_LAYOUT,
  DIVIDER_LIMIT,
  isTopbarAction,
  isTopbarDivider,
  moveTopbarItem,
  pinTopbarAction,
  removeTopbarDivider,
  renameTopbarAction,
  sameTopbarLayout,
  TOPBAR_NAME_MAX,
  TOPBAR_SPACER,
  type TopbarAction,
  type TopbarItem,
  type TopbarLayout,
  unpinnedTopbarActions,
} from "../issue-topbar-preferences";
import styles from "./issueTopbarSettings.module.scss";

interface Props {
  layout: TopbarLayout;
  /** Standard name and icon of each action; `available` is false where
   *  this view can't show it (no project, no list to step through). */
  actions: Record<
    TopbarAction,
    { label: string; icon: string; available: boolean }
  >;
  /** Applies a change; `step: false` joins it to the step before (a name
   *  being typed, a row being dragged), so undo takes it back at once. */
  onChange: (next: TopbarLayout, step?: boolean) => void;
  onUndo?: () => void;
  onDone: () => void;
}

/**
 * "Customize topbar", opened from the "More" menu — as simple as a
 * browser's: a switch per action puts it into the bar or into "More", the
 * grip changes the order, the name can be typed over. The flexible space
 * splits the bar into a left and a right side.
 */
export function IssueTopbarSettings({
  layout,
  actions,
  onChange,
  onUndo,
  onDone,
}: Props) {
  const t = useTranslations();
  const heading = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const [dragging, setDragging] = useState<TopbarItem | null>(null);

  useEffect(() => heading.current?.focus({ preventScroll: true }), []);

  const name = (action: TopbarAction) =>
    layout.names[action] ?? actions[action].label;
  const itemName = (item: TopbarItem) =>
    isTopbarAction(item)
      ? name(item)
      : t(
          item === TOPBAR_SPACER ? "issueTopbar.spacer" : "issueTopbar.divider",
        );
  const dividers = layout.bar.filter(isTopbarDivider).length;

  /** Keeps the keyboard on the grip of the row that moved. */
  const focusGrip = (item: TopbarItem) =>
    requestAnimationFrame(() =>
      list.current
        ?.querySelector<HTMLElement>(`[data-topbar-row="${item}"] [data-grip]`)
        ?.focus({ preventScroll: true }),
    );

  const startDrag = (event: React.PointerEvent, item: TopbarItem) => {
    if (!event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    const grip = event.currentTarget as HTMLElement;
    grip.setPointerCapture(event.pointerId);
    setDragging(item);
    let current = layout;
    let first = true;
    const move = (pointer: PointerEvent) => {
      const rows = [
        ...(list.current?.querySelectorAll<HTMLElement>("[data-topbar-row]") ??
          []),
      ];
      // The slot is the number of rows whose middle the pointer has passed,
      // the moving row left out.
      const others = rows.filter((row) => row.dataset.topbarRow !== item);
      const index = others.filter((row) => {
        const box = row.getBoundingClientRect();
        return pointer.clientY > box.top + box.height / 2;
      }).length;
      const next = moveTopbarItem(current, item, index);
      if (next === current) return;
      current = next;
      onChange(next, first);
      first = false;
    };
    const end = () => {
      grip.removeEventListener("pointermove", move);
      grip.removeEventListener("pointerup", end);
      grip.removeEventListener("pointercancel", end);
      setDragging(null);
    };
    grip.addEventListener("pointermove", move);
    grip.addEventListener("pointerup", end);
    grip.addEventListener("pointercancel", end);
  };

  const grip = (item: TopbarItem, index: number) => (
    <button
      type="button"
      data-grip
      className={styles.grip}
      aria-label={t("issueTopbar.move", { item: itemName(item) })}
      aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
      title={t("issueTopbar.moveHint")}
      onPointerDown={(event) => startDrag(event, item)}
      onKeyDown={(event) => {
        const by =
          event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
        if (!by) return;
        event.preventDefault();
        const next = moveTopbarItem(layout, item, index + by);
        if (next === layout) return;
        onChange(next);
        focusGrip(item);
      }}
    >
      <Icon icon="lucide:grip-vertical" width={15} aria-hidden="true" />
    </button>
  );

  const nameField = (action: TopbarAction) => (
    <input
      className={styles.name}
      value={layout.names[action] ?? ""}
      placeholder={actions[action].label}
      maxLength={TOPBAR_NAME_MAX}
      aria-label={t("issueTopbar.name", { item: actions[action].label })}
      // One undo step per field visit, not per letter.
      onFocus={() => onChange(layout)}
      onChange={(event) =>
        onChange(renameTopbarAction(layout, action, event.target.value), false)
      }
    />
  );

  const actionRow = (action: TopbarAction, pinned: boolean, index = 0) => (
    <li
      key={action}
      className={styles.row}
      data-topbar-row={pinned ? action : undefined}
      data-dragging={dragging === action || undefined}
      data-unavailable={!actions[action].available || undefined}
    >
      {pinned ? grip(action, index) : <span className={styles.gripSpace} />}
      <Icon
        className={styles.icon}
        icon={actions[action].icon}
        width={16}
        aria-hidden="true"
      />
      <span className={styles.nameCell}>
        {nameField(action)}
        {!actions[action].available && (
          <span className={styles.note}>{t("issueTopbar.unavailable")}</span>
        )}
      </span>
      <Switch
        checked={pinned}
        label={t("issueTopbar.show", { item: name(action) })}
        labelHidden
        onChange={(on) => onChange(pinTopbarAction(layout, action, on))}
      />
    </li>
  );

  const unpinned = unpinnedTopbarActions(layout);

  return (
    <div
      role="dialog"
      aria-label={t("issueTopbar.title")}
      className={styles.panel}
    >
      <header className={styles.header}>
        <h2 tabIndex={-1} ref={heading}>
          {t("issueTopbar.title")}
        </h2>
        {onUndo && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            title={t("issueTopbar.undo")}
            aria-label={t("issueTopbar.undo")}
            icon={<Icon icon="lucide:undo-2" width={15} aria-hidden="true" />}
            onClick={onUndo}
          />
        )}
        <Button type="button" variant="primary" size="sm" onClick={onDone}>
          {t("issueTopbar.done")}
        </Button>
      </header>
      <p className={styles.hint}>{t("issueTopbar.hint")}</p>

      <div className={styles.sections}>
        <section aria-labelledby="topbar-in-bar">
          <h3 id="topbar-in-bar">{t("issueTopbar.inBar")}</h3>
          <ol ref={list} className={styles.list}>
            {layout.bar.map((item, index) => {
              if (isTopbarAction(item)) return actionRow(item, true, index);
              const spacer = item === TOPBAR_SPACER;
              return (
                <li
                  key={item}
                  className={styles.row}
                  data-topbar-row={item}
                  data-dragging={dragging === item || undefined}
                  data-structure
                >
                  {grip(item, index)}
                  <Icon
                    className={styles.icon}
                    icon={
                      spacer
                        ? "lucide:move-horizontal"
                        : "lucide:separator-vertical"
                    }
                    width={16}
                    aria-hidden="true"
                  />
                  <span className={styles.nameCell}>
                    <span className={styles.structureName}>
                      {itemName(item)}
                    </span>
                    {spacer && (
                      <span className={styles.note}>
                        {t("issueTopbar.spacerHint")}
                      </span>
                    )}
                  </span>
                  {isTopbarDivider(item) && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      icon={
                        <Icon
                          icon="lucide:trash-2"
                          width={14}
                          aria-hidden="true"
                        />
                      }
                      aria-label={t("issueTopbar.removeDivider")}
                      title={t("issueTopbar.removeDivider")}
                      onClick={() =>
                        onChange(removeTopbarDivider(layout, item))
                      }
                    />
                  )}
                </li>
              );
            })}
          </ol>
          <Button
            type="button"
            variant="text"
            size="sm"
            disabled={dividers >= DIVIDER_LIMIT}
            icon={<Icon icon="lucide:plus" width={14} aria-hidden="true" />}
            onClick={() => onChange(addTopbarDivider(layout))}
          >
            {t("issueTopbar.addDivider")}
          </Button>
        </section>

        {unpinned.length > 0 && (
          <section aria-labelledby="topbar-in-more">
            <h3 id="topbar-in-more">{t("issueTopbar.inMore")}</h3>
            <ul className={styles.list}>
              {unpinned.map((action) => actionRow(action, false))}
            </ul>
          </section>
        )}
      </div>

      <div className={styles.labels}>
        <span id="topbar-labels" className={styles.labelsTitle}>
          {t("issueTopbar.labels")}
        </span>
        <SegmentedControl
          variant="surface"
          fill
          value={layout.labels}
          onChange={(labels) =>
            onChange({
              ...layout,
              labels: labels === "text" ? "text" : "icons",
            })
          }
          items={[
            { value: "icons", label: t("issueTopbar.iconsOnly") },
            { value: "text", label: t("issueTopbar.iconsText") },
          ]}
        />
      </div>

      <footer className={styles.footer}>
        <Button
          type="button"
          variant="outline"
          size="sm"
          full
          disabled={sameTopbarLayout(layout, DEFAULT_TOPBAR_LAYOUT)}
          icon={<Icon icon="lucide:rotate-ccw" width={14} aria-hidden="true" />}
          onClick={() => onChange(DEFAULT_TOPBAR_LAYOUT)}
        >
          {t("issueTopbar.reset")}
        </Button>
      </footer>
    </div>
  );
}
