"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { SegmentedControl } from "@/components/ui/atoms/SegmentedControl/SegmentedControl";
import { Switch } from "@/components/ui/atoms/Switch/Switch";
import {
  addTopbarDivider,
  canAddTopbarDivider,
  DEFAULT_TOPBAR_LAYOUT,
  hideTopbarAction,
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
  type TopbarPlace,
  topbarPlaceOf,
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
 * eye hides it (shown nowhere, listed under "Hidden" until shown again),
 * the grip changes the order — within a list and across to another one —
 * and the name can be typed over. Bar and menu take dividers. The flexible
 * space splits the bar into a left and a right side.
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
  const lists = useRef<HTMLDivElement>(null);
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

  /** Keeps the keyboard on the grip of the row that moved. */
  const focusGrip = (item: TopbarItem) =>
    requestAnimationFrame(() =>
      lists.current
        ?.querySelector<HTMLElement>(`[data-topbar-row="${item}"] [data-grip]`)
        ?.focus({ preventScroll: true }),
    );

  /** Alt + arrows: one step along the list, and past its end into the
   *  next one — the bar's last row goes to the menu's top, the menu's
   *  last among the hidden. */
  const stepItem = (item: TopbarItem, by: -1 | 1) => {
    const place = topbarPlaceOf(layout, item);
    if (!place) return layout;
    const index = layout[place].indexOf(item as never);
    const to = index + by;
    if (to >= 0 && to < layout[place].length)
      return moveTopbarItem(layout, item, to, place);
    const places: TopbarPlace[] = ["bar", "menu", "hidden"];
    const other = places[places.indexOf(place) + by];
    if (!other) return layout;
    return moveTopbarItem(
      layout,
      item,
      by === 1 ? 0 : layout[other].length,
      other,
    );
  };

  const startDrag = (event: React.PointerEvent, item: TopbarItem) => {
    if (!event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    // Listened to on the window: a row that crosses to the other list is
    // drawn anew there, and its old grip is gone.
    const pointerId = event.pointerId;
    setDragging(item);
    let current = layout;
    let first = true;
    let last: { clientY: number } | null = null;
    let frame = 0;
    // Held near the top or bottom edge, the lists scroll along — and the
    // row keeps its place under the pointer while they do.
    const scroll = () => {
      const scroller = lists.current;
      if (scroller && last) {
        const edge = scroller.getBoundingClientRect();
        const by =
          last.clientY < edge.top + 32
            ? -10
            : last.clientY > edge.bottom - 32
              ? 10
              : 0;
        if (by) {
          scroller.scrollBy(0, by);
          move(last);
        }
      }
      frame = requestAnimationFrame(scroll);
    };
    frame = requestAnimationFrame(scroll);
    const move = (pointer: { clientY: number }) => {
      last = pointer;
      // The list under the pointer, or the nearer one; the spacer stays
      // in the bar.
      const boxes = [
        ...(lists.current?.querySelectorAll<HTMLElement>("[data-place]") ?? []),
      ];
      const distance = (box: HTMLElement) => {
        const r = box.getBoundingClientRect();
        return pointer.clientY < r.top
          ? r.top - pointer.clientY
          : pointer.clientY > r.bottom
            ? pointer.clientY - r.bottom
            : 0;
      };
      // The spacer stays in the bar, a divider out of the hidden.
      const target = boxes
        .filter((box) =>
          item === TOPBAR_SPACER
            ? box.dataset.place === "bar"
            : isTopbarAction(item) || box.dataset.place !== "hidden",
        )
        .sort((a, b) => distance(a) - distance(b))[0];
      if (!target) return;
      const place = target.dataset.place as TopbarPlace;
      // The slot is the number of rows whose middle the pointer has passed,
      // the moving row left out.
      const rows = [
        ...target.querySelectorAll<HTMLElement>("[data-topbar-row]"),
      ].filter((row) => row.dataset.topbarRow !== item);
      const index = rows.filter((row) => {
        const box = row.getBoundingClientRect();
        return pointer.clientY > box.top + box.height / 2;
      }).length;
      const next = moveTopbarItem(current, item, index, place);
      if (next === current) return;
      current = next;
      onChange(next, first);
      first = false;
    };
    const onMove = (pointer: PointerEvent) => {
      if (pointer.pointerId === pointerId) move(pointer);
    };
    const end = (pointer: PointerEvent) => {
      if (pointer.pointerId !== pointerId) return;
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      setDragging(null);
      focusGrip(item);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  const grip = (item: TopbarItem) => (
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
        const next = stepItem(item, by);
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

  const actionRow = (action: TopbarAction, place: TopbarPlace) => (
    <li
      key={action}
      className={styles.row}
      data-topbar-row={action}
      data-dragging={dragging === action || undefined}
      data-unavailable={!actions[action].available || undefined}
      data-hidden={place === "hidden" || undefined}
    >
      {grip(action)}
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
      <Button
        type="button"
        variant="ghost"
        size="sm"
        icon={
          <Icon
            icon={place === "hidden" ? "lucide:eye" : "lucide:eye-off"}
            width={14}
            aria-hidden="true"
          />
        }
        aria-label={t(
          place === "hidden" ? "issueTopbar.unhide" : "issueTopbar.hide",
          { item: name(action) },
        )}
        title={t(
          place === "hidden" ? "issueTopbar.unhide" : "issueTopbar.hide",
          { item: name(action) },
        )}
        onClick={() =>
          onChange(hideTopbarAction(layout, action, place !== "hidden"))
        }
      />
      <Switch
        checked={place === "bar"}
        label={t("issueTopbar.show", { item: name(action) })}
        labelHidden
        onChange={(on) => onChange(pinTopbarAction(layout, action, on))}
      />
    </li>
  );

  /** The spacer or a divider: moved and, a divider, removed. */
  const structureRow = (item: TopbarItem) => {
    const spacer = item === TOPBAR_SPACER;
    return (
      <li
        key={item}
        className={styles.row}
        data-topbar-row={item}
        data-dragging={dragging === item || undefined}
        data-structure
      >
        {grip(item)}
        <Icon
          className={styles.icon}
          icon={spacer ? "lucide:move-horizontal" : "lucide:separator-vertical"}
          width={16}
          aria-hidden="true"
        />
        <span className={styles.nameCell}>
          <span className={styles.structureName}>{itemName(item)}</span>
          {spacer && (
            <span className={styles.note}>{t("issueTopbar.spacerHint")}</span>
          )}
        </span>
        {isTopbarDivider(item) && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            icon={<Icon icon="lucide:trash-2" width={14} aria-hidden="true" />}
            aria-label={t("issueTopbar.removeDivider")}
            title={t("issueTopbar.removeDivider")}
            onClick={() => onChange(removeTopbarDivider(layout, item))}
          />
        )}
      </li>
    );
  };

  const addDivider = (place: TopbarPlace) => (
    <Button
      type="button"
      variant="text"
      size="sm"
      disabled={!canAddTopbarDivider(layout, place)}
      icon={<Icon icon="lucide:plus" width={14} aria-hidden="true" />}
      onClick={() => onChange(addTopbarDivider(layout, place))}
    >
      {t("issueTopbar.addDivider")}
    </Button>
  );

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

      <div ref={lists} className={styles.sections}>
        <section aria-labelledby="topbar-in-bar">
          <h3 id="topbar-in-bar">{t("issueTopbar.inBar")}</h3>
          <ol className={styles.list} data-place="bar">
            {layout.bar.map((item) =>
              isTopbarAction(item)
                ? actionRow(item, "bar")
                : structureRow(item),
            )}
          </ol>
          {addDivider("bar")}
        </section>

        <section aria-labelledby="topbar-in-more">
          <h3 id="topbar-in-more">{t("issueTopbar.inMore")}</h3>
          <ol className={styles.list} data-place="menu">
            {layout.menu.map((item) =>
              isTopbarAction(item)
                ? actionRow(item, "menu")
                : structureRow(item),
            )}
            {!layout.menu.some(isTopbarAction) && (
              <li className={styles.emptyRow}>{t("issueTopbar.menuEmpty")}</li>
            )}
            <li className={styles.row} data-structure data-fixed>
              <span className={styles.gripSpace}>
                <Icon icon="lucide:lock" width={13} aria-hidden="true" />
              </span>
              <Icon
                className={styles.icon}
                icon="lucide:sliders-horizontal"
                width={16}
                aria-hidden="true"
              />
              <span className={styles.nameCell}>
                <span className={styles.structureName}>
                  {t("issueTopbar.menu")}
                </span>
                <span className={styles.note}>
                  {t("issueTopbar.fixedLast")}
                </span>
              </span>
            </li>
          </ol>
          {addDivider("menu")}
        </section>

        <section aria-labelledby="topbar-hidden">
          <h3 id="topbar-hidden">{t("issueTopbar.inHidden")}</h3>
          <ol className={styles.list} data-place="hidden">
            {layout.hidden.map((action) => actionRow(action, "hidden"))}
            {!layout.hidden.length && (
              <li className={styles.emptyRow}>
                {t("issueTopbar.hiddenEmpty")}
              </li>
            )}
          </ol>
        </section>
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
