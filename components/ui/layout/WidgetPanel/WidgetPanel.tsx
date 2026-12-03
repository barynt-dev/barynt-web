"use client";

import { Icon } from "@iconify/react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/atoms/Button/Button";
import { Input } from "@/components/ui/atoms/Input/Input";
import {
  scrollFade,
  scrollFadeClass,
} from "@/components/ui/atoms/ScrollFade/ScrollFade";
import { useHasOpenModal } from "@/lib/context";
import { PHONE_QUERY, useMediaQuery } from "@/lib/utils/useMediaQuery";
import { useSwipeToClose } from "@/lib/utils/useSwipeToClose";
import styles from "./widgetPanel.module.scss";

/** One kind of widget, as a card: a name and its preview. */
export interface PanelItem {
  id: string;
  name: string;
  /** What the search looks into besides the name. */
  hint?: string;
  group: string;
  /** Can't be added (it is there already, or there is no room). */
  disabled?: boolean;
  /** A word beside the name, e.g. "there already". */
  note?: string;
}

export interface PanelGroup {
  id: string;
  label: string;
}

/** What a detail view can do with the panel around it. */
export interface PanelDetailApi {
  /** Back to the cards. */
  back: () => void;
  /** Something was added: back to the cards, counted (`count` widgets). */
  added: (count?: number) => void;
}

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  groups: PanelGroup[];
  items: PanelItem[];
  renderThumb: (item: PanelItem) => React.ReactNode;
  /** The choice after a click on a card: the item in detail, with what it
   *  needs (sizes, options) and the buttons that add it. */
  renderDetail: (item: PanelItem, api: PanelDetailApi) => React.ReactNode;
  labels: {
    search: string;
    all: string;
    done: string;
    close: string;
    back: string;
    empty: string;
    added: (count: number) => string;
    open: (name: string) => string;
    resize: string;
  };
}

const MIN_WIDTH = 320;
const START_WIDTH = 420;

/**
 * "Add widget" as a modal panel in two steps. First the cards — a name and a
 * preview each, a search that works from the keyboard, the groups as tabs.
 * A click on a card leads to its detail in the same panel: sizes, options,
 * the button that adds it. Adding goes back to the cards, which stay put
 * (search, scroll), so several widgets go in one after the other; the
 * counter below counts what came along. On a phone it is a high sheet.
 *
 * Drawn by whoever owns the page rather than opened through the modal
 * stack, so what it shows (which widgets are there already) is current.
 */
export function WidgetPanel({
  open,
  onClose,
  title,
  groups,
  items,
  renderThumb,
  renderDetail,
  labels,
}: Props) {
  const isPhone = useMediaQuery(PHONE_QUERY);
  const hasOpenModal = useHasOpenModal();
  const bodyRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const swipe = useSwipeToClose(onClose, bodyRef);
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("all");
  const [selected, setSelected] = useState<string | null>(null);
  const [added, setAdded] = useState(0);
  const [flash, setFlash] = useState<string | null>(null);
  const [width, setWidth] = useState(START_WIDTH);

  // A fresh start each time it opens.
  useEffect(() => {
    if (!open) return;
    setAdded(0);
    setQuery("");
    setGroup("all");
    setSelected(null);
    // The keyboard stays down on a phone.
    if (!window.matchMedia(PHONE_QUERY).matches)
      requestAnimationFrame(() => searchRef.current?.focus());
  }, [open]);

  // Escape steps back, then closes — unless a window is open on top, which
  // takes the key. It doesn't reach the page: Escape there would leave edit
  // mode or close the issue.
  useEffect(() => {
    if (!open || hasOpenModal) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.stopPropagation();
      if (selected) setSelected(null);
      else onClose();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [open, hasOpenModal, onClose, selected]);

  useEffect(() => {
    if (!flash) return;
    const timer = setTimeout(() => setFlash(null), 900);
    return () => clearTimeout(timer);
  }, [flash]);

  if (!open) return null;

  const needle = query.trim().toLowerCase();
  const shown = items.filter(
    (item) =>
      (group === "all" || item.group === group) &&
      (!needle ||
        item.name.toLowerCase().includes(needle) ||
        item.hint?.toLowerCase().includes(needle)),
  );
  const current = items.find((item) => item.id === selected) ?? null;
  const detail = current
    ? renderDetail(current, {
        back: () => setSelected(null),
        added: (count = 1) => {
          setAdded((total) => total + count);
          setFlash(current.id);
          setSelected(null);
        },
      })
    : null;

  const openItem = (item: PanelItem) => {
    if (!item.disabled) setSelected(item.id);
  };

  const cards = () => [
    ...(gridRef.current?.querySelectorAll<HTMLElement>("[data-card]") ?? []),
  ];

  /** Arrow keys move over the cards like over a grid. */
  const onGridKey = (event: React.KeyboardEvent) => {
    const list = cards();
    const at = list.indexOf(document.activeElement as HTMLElement);
    if (at < 0) return;
    const row = gridRef.current?.querySelector("[data-cards]");
    const columns = row
      ? getComputedStyle(row).gridTemplateColumns.split(" ").length
      : 2;
    const step =
      event.key === "ArrowRight"
        ? 1
        : event.key === "ArrowLeft"
          ? -1
          : event.key === "ArrowDown"
            ? columns
            : event.key === "ArrowUp"
              ? -columns
              : 0;
    if (!step) return;
    event.preventDefault();
    const next = list[at + step];
    if (next) next.focus();
    else if (step < 0) searchRef.current?.focus();
  };

  const resize = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    setWidth(
      Math.round(
        Math.min(
          Math.max(event.clientX, MIN_WIDTH),
          Math.min(760, window.innerWidth - 64),
        ),
      ),
    );
  };

  return createPortal(
    <div className={styles.overlay}>
      {/* A modal: the page behind is dimmed and a click on it closes. */}
      <button
        type="button"
        className={styles.scrim}
        aria-label={labels.close}
        tabIndex={-1}
        onClick={onClose}
      />
      <aside
        className={styles.panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-sheet={isPhone || undefined}
        style={
          isPhone
            ? swipe.style
            : ({ "--panel-w": `${width}px` } as React.CSSProperties)
        }
        {...(isPhone ? swipe.handlers : {})}
      >
        <header className={styles.head}>
          {current ? (
            <button
              type="button"
              className={styles.back}
              onClick={() => setSelected(null)}
              aria-label={labels.back}
              title={labels.back}
            >
              <Icon icon="lucide:arrow-left" width={18} />
            </button>
          ) : (
            <Icon
              icon="lucide:layout-dashboard"
              width={16}
              aria-hidden="true"
            />
          )}
          <h2>{current ? current.name : title}</h2>
          <button
            type="button"
            className={styles.close}
            onClick={onClose}
            aria-label={labels.close}
            title={labels.close}
          >
            <Icon icon="lucide:x" width={18} />
          </button>
        </header>

        {/* The cards stay mounted under a detail: search and scroll are
            where they were when it goes back. */}
        <div className={styles.list} hidden={!!current}>
          <div className={styles.tools}>
            <Input
              ref={searchRef}
              variant="search"
              value={query}
              placeholder={labels.search}
              aria-label={labels.search}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "ArrowDown") {
                  event.preventDefault();
                  cards()[0]?.focus();
                } else if (event.key === "Enter" && shown[0]) {
                  event.preventDefault();
                  openItem(shown[0]);
                }
              }}
            />
            <div
              ref={scrollFade}
              className={`${styles.chips} ${scrollFadeClass}`}
            >
              {[{ id: "all", label: labels.all }, ...groups].map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  className={styles.chip}
                  aria-pressed={group === entry.id}
                  onClick={() => setGroup(entry.id)}
                >
                  {entry.label}
                </button>
              ))}
            </div>
          </div>

          <div ref={bodyRef} className={styles.body}>
            {/* biome-ignore lint/a11y/noStaticElementInteractions: arrow keys only move the focus between the cards */}
            <div ref={gridRef} onKeyDown={onGridKey}>
              {groups.map((entry) => {
                const inGroup = shown.filter((item) => item.group === entry.id);
                if (inGroup.length === 0) return null;
                return (
                  <section key={entry.id} className={styles.section}>
                    <h3>{entry.label}</h3>
                    <div className={styles.cards} data-cards>
                      {inGroup.map((item) => (
                        <div
                          key={item.id}
                          className={styles.card}
                          data-flash={flash === item.id || undefined}
                          data-disabled={item.disabled || undefined}
                        >
                          {/* A previewed widget holds buttons of its own, so
                              the one that opens it lies over it. */}
                          <span className={styles.thumb}>
                            {renderThumb(item)}
                          </span>
                          <span className={styles.name}>
                            <span className={styles.nameText}>{item.name}</span>
                            {item.note && (
                              <span className={styles.note}>{item.note}</span>
                            )}
                            {flash === item.id ? (
                              <Icon
                                icon="lucide:check"
                                width={13}
                                className={styles.done}
                              />
                            ) : null}
                          </span>
                          <button
                            type="button"
                            data-card
                            className={styles.cover}
                            disabled={item.disabled}
                            aria-label={labels.open(item.name)}
                            onClick={() => openItem(item)}
                          />
                        </div>
                      ))}
                    </div>
                  </section>
                );
              })}
              {shown.length === 0 && (
                <p className={styles.empty}>{labels.empty}</p>
              )}
            </div>
          </div>

          <footer className={styles.foot}>
            {added > 0 && (
              <span className={styles.added} role="status">
                {labels.added(added)}
              </span>
            )}
            <span className={styles.spacer} />
            <Button variant="primary" onClick={onClose}>
              {labels.done}
            </Button>
          </footer>
        </div>

        {detail && <div className={styles.detail}>{detail}</div>}

        {!isPhone && (
          <div
            aria-hidden="true"
            className={styles.resize}
            onPointerDown={(event) =>
              event.currentTarget.setPointerCapture(event.pointerId)
            }
            onPointerMove={resize}
          />
        )}
      </aside>
    </div>,
    document.body,
  );
}

/** The layout of a detail: what scrolls, and the buttons under it. */
export function PanelDetail({
  children,
  footer,
}: {
  children: React.ReactNode;
  footer: React.ReactNode;
}) {
  return (
    <>
      <div className={styles.detailBody}>{children}</div>
      <footer className={styles.foot}>{footer}</footer>
    </>
  );
}

/** A line or two of what the widget is. */
export function PanelDesc({ children }: { children: React.ReactNode }) {
  return <p className={styles.desc}>{children}</p>;
}

/** A labelled group of choices in a detail (size, view, background …). */
export function PanelSection({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <fieldset className={styles.section2}>
      <legend>{label}</legend>
      {children}
    </fieldset>
  );
}

/** The sizes (or any other choice) as previews to pick from. */
export function PanelChoices<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (next: T) => void;
  options: { value: T; label: string; node: React.ReactNode }[];
}) {
  return (
    <div className={styles.choices}>
      {options.map((option) => (
        // A previewed widget holds buttons of its own, so the one that picks
        // it lies over it, not around it.
        <div
          key={option.value}
          className={styles.choice}
          data-picked={option.value === value || undefined}
        >
          <span className={styles.choiceThumb}>{option.node}</span>
          <span className={styles.choiceLabel}>{option.label}</span>
          <button
            type="button"
            className={styles.cover}
            aria-pressed={option.value === value}
            aria-label={option.label}
            onClick={() => onChange(option.value)}
          />
        </div>
      ))}
    </div>
  );
}
