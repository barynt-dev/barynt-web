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
import { useModalDepth, useTopModalPlacement } from "@/lib/context";
import { startPointerDrag } from "@/lib/utils/pointerDrag";
import {
  PHONE_QUERY,
  SHEET_QUERY,
  useMediaQuery,
} from "@/lib/utils/useMediaQuery";
import { useSidePanelWidth } from "@/lib/utils/useSidePanelWidth";
import { useBottomSpace, useSideSpace } from "@/lib/utils/useSideSpace";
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
  /** Greyed, but still opens: something has to happen before it can be
   *  added (its detail says what). */
  muted?: boolean;
  /** Its icon: a phone lists the widgets as rows, with it in front. */
  icon?: string;
  /** Does this on a click instead of opening a detail ("Create …"). */
  action?: () => void;
}

export interface PanelGroup {
  id: string;
  label: string;
}

/**
 * A widget pulled out of the panel onto the page, from the moment it
 * leaves the card: the page shows where it would land and takes it there.
 */
export interface PanelDrag {
  move: (x: number, y: number, target: Element | null) => void;
  /** Lands it; `false` when nothing there takes it, `"detail"` when the
   *  page keeps the place while the item's detail is filled in. */
  drop: (x: number, y: number, target: Element | null) => boolean | "detail";
  cancel: () => void;
}

/** What a detail view can do with the panel around it. */
export interface PanelDetailApi {
  /** Back to the cards. */
  back: () => void;
  /** Something was added: back to the cards, counted (`count` widgets). */
  added: (count?: number) => void;
  /**
   * From a press on the detail's preview: pulled out, the widget goes where
   * it is dropped on the page (`start` hands the page's side of it), and
   * counts as added. With a mouse or a pen, and beside the page only.
   */
  drag: (
    event: React.PointerEvent<HTMLElement>,
    start: () => PanelDrag | null,
  ) => void;
}

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  className?: string;
  groups: PanelGroup[];
  items: PanelItem[];
  renderThumb: (item: PanelItem) => React.ReactNode;
  /** The choice after a click on a card: the item in detail, with what it
   *  needs (sizes, options) and the buttons that add it. */
  renderDetail: (item: PanelItem, api: PanelDetailApi) => React.ReactNode;
  /** A card pulled out onto the page: where it lands, it is added as it
   *  comes. Hands back how to start that, for the cards that can. */
  dragOut?: (item: PanelItem) => (() => PanelDrag | null) | undefined;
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
    /** "Progress added", after adding on a phone. */
    addedOne: (name: string) => string;
  };
  /** Takes the last change back — offered after adding on a phone, where
   *  the panel closes so the page shows what came in. */
  undo?: { label: string; run: () => void };
  /** A detail was left — back to the cards, to another, or closed. */
  onDetailLeave?: () => void;
}

/**
 * "Add widget" as a modal panel in two steps. First the cards — a name and a
 * preview each, a search that works from the keyboard, the groups as tabs.
 * A click on a card leads to its detail in the same panel: sizes, options,
 * the button that adds it. Adding goes back to the cards, which stay put
 * (search, scroll), so several widgets go in one after the other; the
 * counter below counts what came along. Below 900px it is a sheet from
 * below, the page above it; a phone lists the widgets as rows and closes
 * after adding, with a line that can take it back.
 *
 * Drawn by whoever owns the page rather than opened through the modal
 * stack, so what it shows (which widgets are there already) is current.
 */
export function WidgetPanel({
  open,
  onClose,
  title,
  className,
  groups,
  items,
  renderThumb,
  renderDetail,
  dragOut,
  labels,
  undo,
  onDetailLeave,
}: Props) {
  const isPhone = useMediaQuery(PHONE_QUERY);
  // Upright tablet and phone: a sheet from below, the page above it.
  const sheet = useMediaQuery(SHEET_QUERY);
  // The modals open when it came (an issue shown as a window) stay under it;
  // one opened from it (a filter) goes on top.
  const depth = useModalDepth();
  const wasOpen = useRef(false);
  const base = useRef(0);
  if (open && !wasOpen.current) base.current = depth;
  wasOpen.current = open;
  const hasOpenModal = depth > base.current;
  // A window on the left opened from here (a widget's settings, right
  // after adding it) takes the panel's place; closed, the panel is back.
  const topPlacement = useTopModalPlacement();
  const replaced = open && !sheet && hasOpenModal && topPlacement === "left";
  const bodyRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const swipe = useSwipeToClose(onClose, bodyRef);
  /** What was just added on a phone, shown once the panel has closed. */
  const [notice, setNotice] = useState<{ name: string; at: number } | null>(
    null,
  );
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("all");
  const [selected, setSelected] = useState<string | null>(null);
  const [added, setAdded] = useState(0);
  const [flash, setFlash] = useState<string | null>(null);
  // As wide as a widget's settings, which take its place (`useSidePanelWidth`).
  const [width, setWidth] = useSidePanelWidth();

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
  // takes the key. It doesn't reach the page or a window below: Escape there
  // would leave edit mode or close the issue. On `window`, so it comes before
  // the modals' own listener on the document.
  useEffect(() => {
    if (!open || hasOpenModal) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.stopPropagation();
      if (selected) setSelected(null);
      else onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, hasOpenModal, onClose, selected]);

  // Leaving a detail, by whatever way, is told once.
  const shownDetail = open ? selected : null;
  const lastDetail = useRef<string | null>(null);
  const leave = useRef(onDetailLeave);
  leave.current = onDetailLeave;
  useEffect(() => {
    if (lastDetail.current && lastDetail.current !== shownDetail)
      leave.current?.();
    lastDetail.current = shownDetail;
  }, [shownDetail]);

  useEffect(() => {
    if (!flash) return;
    const timer = setTimeout(() => setFlash(null), 900);
    return () => clearTimeout(timer);
  }, [flash]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  // Beside an expanded issue window or the issue's page instead of over it;
  // as a sheet, the page keeps what it covers free.
  useSideSpace(panelRef, open && !sheet && !replaced);
  useBottomSpace(panelRef, open && sheet);

  /**
   * A press that moves becomes a drag out of the panel: a copy of what was
   * pressed follows the pointer, the page under it shows the slot. While it
   * runs the panel lets the pointer through to the page (no dimming, no
   * click-away). Touch keeps scrolling the cards; a sheet has the page
   * above, out of reach.
   */
  const pull = (
    event: React.PointerEvent<HTMLElement>,
    start: () => PanelDrag | null,
    landed: (result: true | "detail") => void,
  ) => {
    if (sheet || event.pointerType === "touch" || event.button !== 0) return;
    let out: PanelDrag | null = null;
    const root = document.documentElement;
    const finish = () => delete root.dataset.widgetDragging;
    startPointerDrag(event, {
      // A card's button lies over it: the copy shows the card.
      source:
        event.currentTarget.closest<HTMLElement>("[data-drag-source]") ??
        event.currentTarget,
      ghostClass: styles.ghost,
      onStart: () => {
        out = start();
        root.dataset.widgetDragging = "";
      },
      onMove: (x, y, target) =>
        out?.move(x, y, panelRef.current?.contains(target) ? null : target),
      onDrop: (x, y, target) => {
        finish();
        if (!out || panelRef.current?.contains(target)) {
          out?.cancel();
          return;
        }
        const result = out.drop(x, y, target);
        if (result) landed(result);
      },
      onCancel: () => {
        finish();
        out?.cancel();
      },
    });
  };

  if (!open)
    return notice
      ? createPortal(
          <div
            key={notice.at}
            className={styles.notice}
            role="status"
            aria-live="polite"
          >
            <span className={styles.noticeText}>
              {labels.addedOne(notice.name)}
            </span>
            {undo && (
              <Button
                variant="text"
                size="sm"
                type="button"
                className={styles.noticeUndo}
                onClick={() => {
                  undo.run();
                  setNotice(null);
                }}
              >
                {undo.label}
              </Button>
            )}
          </div>,
          document.body,
        )
      : null;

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
          // A phone has no room for both: the panel goes, the page shows
          // what came in, a line below can take it back.
          if (isPhone) {
            setNotice({ name: current.name, at: Date.now() });
            onClose();
          }
        },
        drag: (event, start) =>
          pull(event, start, () => {
            setAdded((total) => total + 1);
            setFlash(current.id);
            setSelected(null);
          }),
      })
    : null;

  const openItem = (item: PanelItem) => {
    if (item.disabled) return;
    if (item.action) item.action();
    else setSelected(item.id);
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
    const left = panelRef.current?.getBoundingClientRect().left ?? 0;
    setWidth(event.clientX - left);
  };

  return createPortal(
    <div
      className={styles.overlay}
      // Editors that listen for Escape themselves leave it to the panel.
      data-widget-panel
      hidden={replaced}
      // Above the modals that were open when it came (see `useModalDepth`).
      style={
        base.current
          ? { zIndex: `calc(var(--z-overlay) + ${base.current * 2 - 1})` }
          : undefined
      }
    >
      {/* A modal: the page behind is dimmed and a click on it closes. */}
      <button
        type="button"
        className={styles.scrim}
        aria-label={labels.close}
        tabIndex={-1}
        onClick={onClose}
      />
      <aside
        ref={panelRef}
        className={className ? `${styles.panel} ${className}` : styles.panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-sheet={sheet || undefined}
        // A detail takes the whole height of a sheet: its settings are many.
        data-detail={(sheet && !!current) || undefined}
        style={
          sheet
            ? swipe.style
            : ({ "--panel-w": `${width}px` } as React.CSSProperties)
        }
        {...(sheet ? swipe.handlers : {})}
      >
        <header className={styles.head}>
          {current ? (
            <Button
              variant="ghost"
              size="md"
              type="button"
              onClick={() => setSelected(null)}
              aria-label={labels.back}
              title={labels.back}
              icon={<Icon icon="lucide:arrow-left" width={18} />}
            />
          ) : (
            <Icon
              icon="lucide:layout-dashboard"
              width={16}
              aria-hidden="true"
            />
          )}
          <h2>{current ? current.name : title}</h2>
          <Button
            variant="ghost"
            size="md"
            type="button"
            onClick={onClose}
            aria-label={labels.close}
            title={labels.close}
            icon={<Icon icon="lucide:x" width={18} />}
          />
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
                    {isPhone ? (
                      // A phone: rows to run the thumb down, an icon each;
                      // the preview comes big in the detail.
                      <div className={styles.rows} data-cards>
                        {inGroup.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            data-card
                            className={styles.row}
                            data-flash={flash === item.id || undefined}
                            data-muted={item.muted || undefined}
                            disabled={item.disabled}
                            aria-label={labels.open(item.name)}
                            onClick={() => openItem(item)}
                          >
                            <span className={styles.rowIcon} aria-hidden="true">
                              <Icon
                                icon={item.icon ?? "lucide:square"}
                                width={20}
                              />
                            </span>
                            <span className={styles.rowText}>
                              <span className={styles.rowName}>
                                {item.name}
                                {item.note && (
                                  <span className={styles.note}>
                                    {item.note}
                                  </span>
                                )}
                              </span>
                              {item.hint && (
                                <span className={styles.rowHint}>
                                  {item.hint}
                                </span>
                              )}
                            </span>
                            <Icon
                              icon="lucide:chevron-right"
                              width={16}
                              className={styles.rowChevron}
                              aria-hidden="true"
                            />
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className={styles.cards} data-cards>
                        {inGroup.map((item) => (
                          <div
                            key={item.id}
                            className={styles.card}
                            data-drag-source
                            data-flash={flash === item.id || undefined}
                            data-disabled={item.disabled || undefined}
                            data-muted={item.muted || undefined}
                          >
                            {/* A previewed widget holds buttons of its own, so
                              the one that opens it lies over it. */}
                            <span className={styles.thumb}>
                              {renderThumb(item)}
                            </span>
                            <span className={styles.name}>
                              <span className={styles.nameText}>
                                {item.name}
                              </span>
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
                              onPointerDown={(event) => {
                                const start = !item.disabled && dragOut?.(item);
                                if (!start) return;
                                pull(event, start, (result) => {
                                  // Its place is kept on the page; what
                                  // goes in is picked in its detail.
                                  if (result === "detail") {
                                    setSelected(item.id);
                                    return;
                                  }
                                  setAdded((total) => total + 1);
                                  setFlash(item.id);
                                });
                              }}
                            />
                          </div>
                        ))}
                      </div>
                    )}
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

        {!sheet && (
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
  onDrag,
}: {
  value: T;
  onChange: (next: T) => void;
  options: { value: T; label: string; node: React.ReactNode }[];
  /** A press on a choice that may become a drag (`PanelDetailApi.drag`):
   *  pulled out onto the page, the item comes in that choice. */
  onDrag?: (choice: T, event: React.PointerEvent<HTMLElement>) => void;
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
          data-drag-source
        >
          <span className={styles.choiceThumb}>{option.node}</span>
          <span className={styles.choiceLabel}>{option.label}</span>
          <button
            type="button"
            className={styles.cover}
            aria-pressed={option.value === value}
            aria-label={option.label}
            data-draggable={!!onDrag || undefined}
            onClick={() => onChange(option.value)}
            onPointerDown={(event) => onDrag?.(option.value, event)}
          />
        </div>
      ))}
    </div>
  );
}
