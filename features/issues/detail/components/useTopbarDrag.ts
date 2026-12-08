"use client";

import { type RefObject, useEffect, useRef } from "react";
import { type DragPointer, startPointerDrag } from "@/lib/utils/pointerDrag";
import {
  isTopbarAction,
  isTopbarDecoration,
  isTopbarGroup,
  type TopbarAction,
  type TopbarGroup,
  type TopbarItem,
  type TopbarZone,
} from "../issue-topbar-preferences";

const GROUP_DELAY = 550;
const OVERFLOW_DELAY = 750;

// The drag copy lives outside the header container. Preserve the resolved
// styles so its text, icons and responsive visibility still match the bar.
function matchPreviewLayout(source: HTMLElement, ghost: HTMLElement) {
  const selector = "span, div, img, svg";
  const originals = [
    source,
    ...source.querySelectorAll<HTMLElement | SVGElement>(selector),
  ];
  const copies = [
    ghost,
    ...ghost.querySelectorAll<HTMLElement | SVGElement>(selector),
  ];
  const properties = [
    "display",
    "align-items",
    "justify-content",
    "gap",
    "padding",
    "font-family",
    "font-size",
    "font-weight",
    "line-height",
    "white-space",
    "text-overflow",
    "overflow",
    "color",
    "text-decoration",
  ];
  const childProperties = [
    "position",
    "width",
    "height",
    "flex-shrink",
    "clip",
    "clip-path",
    "opacity",
  ];

  for (const [index, original] of originals.entries()) {
    const copy = copies[index];
    const css = getComputedStyle(original);
    for (const property of properties)
      copy.style.setProperty(property, css.getPropertyValue(property));
    if (index > 0) {
      for (const property of childProperties)
        copy.style.setProperty(property, css.getPropertyValue(property));
    }
  }
}

export function useTopbarDrag(
  root: RefObject<HTMLElement | null>,
  overflow: RefObject<HTMLElement | null>,
  editor: RefObject<HTMLElement | null>,
  ghostClass: string,
  onDrop: (
    item: TopbarItem,
    zone: TopbarZone,
    before?: TopbarItem,
    at?: number,
  ) => void,
  onGroup: (item: TopbarAction, target: TopbarAction | TopbarGroup) => void,
  onOverflowChange: (open: boolean) => void,
) {
  const stop = useRef<(() => void) | null>(null);
  const callbacks = useRef({ onDrop, onGroup, onOverflowChange });
  callbacks.current = { onDrop, onGroup, onOverflowChange };

  useEffect(() => () => stop.current?.(), []);

  return (
    pointer: DragPointer,
    item: TopbarItem,
    source: HTMLElement,
    pickedUp = false,
  ) => {
    stop.current?.();
    let marker: HTMLElement | null = null;
    let preview: HTMLElement | null = null;
    let groupTarget: HTMLElement | null = null;
    let groupReady = false;
    let openedOverflow = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let scrollFrame = 0;

    const scrollList = (area: HTMLElement | undefined, y: number) => {
      cancelAnimationFrame(scrollFrame);
      const list = area?.closest<HTMLElement>("[data-topbar-palette-scroll]");
      if (!list || list.scrollHeight <= list.clientHeight) return;
      const rect = list.getBoundingClientRect();
      const direction = y < rect.top + 24 ? -1 : y > rect.bottom - 24 ? 1 : 0;
      if (!direction) return;
      const step = () => {
        const previous = list.scrollTop;
        list.scrollTop += direction * 7;
        if (previous !== list.scrollTop)
          scrollFrame = requestAnimationFrame(step);
      };
      scrollFrame = requestAnimationFrame(step);
    };

    const clearMarker = () => {
      marker?.removeAttribute("data-topbar-drop");
      marker?.style.removeProperty("--topbar-drop-x");
      marker?.style.removeProperty("--topbar-drop-width");
      marker?.style.removeProperty("--topbar-drop-height");
      marker = null;
    };

    const findTarget = (x: number, y: number, target: Element | null) => {
      const more = target?.closest<HTMLElement>("[data-issue-more]");
      const rect = more?.getBoundingClientRect();
      const trigger =
        rect &&
        x >= rect.left + rect.width * 0.2 &&
        x <= rect.right - rect.width * 0.2
          ? more
          : null;
      const area =
        (item !== "more" && trigger) ||
        target?.closest<HTMLElement>("[data-topbar-zone]");
      if (!area) return;
      const inEditor = editor.current?.contains(area) ?? false;
      if (
        !inEditor &&
        !root.current?.contains(area) &&
        overflow.current !== area
      )
        return;
      const zone: TopbarZone =
        area === trigger || area.dataset.topbarZone === "overflow"
          ? "overflow"
          : "bar";
      if (
        zone === "overflow" &&
        (item === "more" ||
          (isTopbarDecoration(item) &&
            source.dataset.topbarTemplate === "true"))
      )
        return;

      const rows = Array.from(
        area.querySelectorAll<HTMLElement>("[data-topbar-item]"),
      ).filter((row) => row.dataset.topbarItem !== item);
      const next = rows.find((row) => {
        const rect = (
          inEditor ? (row.firstElementChild ?? row) : row
        ).getBoundingClientRect();
        return inEditor || zone === "overflow"
          ? y < rect.top + rect.height / 2
          : x < rect.left + rect.width / 2;
      });

      const hovered = target?.closest<HTMLElement>("[data-topbar-item]");
      const id = hovered?.dataset.topbarItem;
      const bounds = hovered?.getBoundingClientRect();
      // Keep reordering at the edges and grouping in the middle.
      const candidate =
        !inEditor &&
        zone !== "overflow" &&
        isTopbarAction(item) &&
        item !== "more" &&
        id &&
        id !== "more" &&
        id !== item &&
        bounds &&
        x >= bounds.left + bounds.width * 0.25 &&
        x <= bounds.right - bounds.width * 0.25 &&
        (isTopbarAction(id) || isTopbarGroup(id))
          ? hovered
          : null;

      let at: number | undefined;
      let insertX: number | undefined;
      if (zone === "bar") {
        const track = area.getBoundingClientRect();
        const gap = target?.closest<HTMLElement>("[data-topbar-gap]");
        if (gap) {
          const start = Number(gap.dataset.from);
          const end = Number(gap.dataset.to);
          const rect = gap.getBoundingClientRect();
          // The elastic gap maps the pointer to the same part of the free space
          // when buttons later move or the viewport changes.
          const inset = Math.min(20, rect.width / 4);
          const fraction = Math.min(
            1,
            Math.max(0, (x - rect.left) / Math.max(1, rect.width)),
          );
          at =
            x <= track.left + inset
              ? 0
              : x >= track.right - inset
                ? 1
                : start + (end - start) * fraction;
          insertX = x - track.left;
        } else {
          const nearby = hovered ?? next ?? rows.at(-1);
          at = Number(
            nearby?.dataset.topbarAnchor ??
              (x < track.left + track.width / 2 ? 0 : 1),
          );
          const edge = bounds
            ? x < bounds.left + bounds.width / 2
              ? bounds.left
              : bounds.right
            : x;
          insertX = edge - track.left;
        }
      }
      return {
        area,
        zone,
        next,
        candidate,
        at,
        insertX,
        overflowTrigger:
          zone === "overflow" && area === trigger ? trigger : null,
      };
    };

    const previewId =
      source.dataset.topbarTemplate === "true"
        ? item.startsWith("divider:")
          ? "divider:preview"
          : "space:preview"
        : item;
    const owner = source.closest('[data-topbar-zone="bar"]')
      ? source
      : root.current?.querySelector(
          `[data-topbar-preview-item="${previewId}"]`,
        );
    const visual = owner?.firstElementChild;
    const previewSource = visual instanceof HTMLElement ? visual : source;
    const { width, height } = previewSource.getBoundingClientRect();

    stop.current = startPointerDrag(pointer, {
      source,
      pickedUp,
      ghostClass,
      previewSource,
      onStart: (ghost) => {
        preview = ghost;
        matchPreviewLayout(previewSource, ghost);
        ghost.setAttribute("data-topbar-preview", "");
        source.setAttribute("data-topbar-dragging", "");
        editor.current?.setAttribute("data-topbar-editor-dragging", "");
      },
      onMove: (x, y, target) => {
        clearMarker();
        const drop = findTarget(x, y, target);
        // Leave the size-matched drop slot visible in the toolbar.
        if (preview)
          preview.style.translate =
            drop?.zone === "bar" ? `0 ${height + 6}px` : "";
        scrollList(drop?.area, y);
        const candidate = drop?.candidate ?? drop?.overflowTrigger ?? null;
        if (candidate !== groupTarget) {
          clearTimeout(timer);
          groupTarget?.removeAttribute("data-topbar-group-target");
          groupTarget = candidate;
          groupReady = false;
          if (candidate && drop?.overflowTrigger) {
            if (!openedOverflow && !isTopbarDecoration(item)) {
              timer = setTimeout(() => {
                openedOverflow = true;
                callbacks.current.onOverflowChange(true);
              }, OVERFLOW_DELAY);
            }
          } else if (candidate) {
            candidate.setAttribute("data-topbar-group-target", "pending");
            timer = setTimeout(() => {
              groupReady = true;
              clearMarker();
              candidate.setAttribute("data-topbar-group-target", "ready");
            }, GROUP_DELAY);
          }
        }
        if (!drop || groupReady) return;
        if (drop.insertX !== undefined) {
          marker = drop.area;
          marker.style.setProperty("--topbar-drop-x", `${drop.insertX}px`);
          marker.style.setProperty("--topbar-drop-width", `${width}px`);
          marker.style.setProperty("--topbar-drop-height", `${height}px`);
          marker.setAttribute("data-topbar-drop", "track");
        } else {
          marker = drop.next ?? drop.area;
          marker.setAttribute("data-topbar-drop", drop.next ? "before" : "end");
        }
      },
      onDrop: (x, y, target) => {
        const drop = findTarget(x, y, target);
        if (!drop) return;
        const id = drop.candidate?.dataset.topbarItem;
        if (
          groupReady &&
          groupTarget === drop.candidate &&
          id &&
          isTopbarAction(item) &&
          (isTopbarAction(id) || isTopbarGroup(id))
        ) {
          callbacks.current.onGroup(item, id);
        } else {
          callbacks.current.onDrop(
            item,
            drop.zone,
            drop.next?.dataset.topbarItem as TopbarItem | undefined,
            drop.at,
          );
        }
      },
      onCancel: () => {},
      onFinish: () => {
        cancelAnimationFrame(scrollFrame);
        clearTimeout(timer);
        groupTarget?.removeAttribute("data-topbar-group-target");
        clearMarker();
        source.removeAttribute("data-topbar-dragging");
        editor.current?.removeAttribute("data-topbar-editor-dragging");
        stop.current = null;
        if (openedOverflow)
          queueMicrotask(() => callbacks.current.onOverflowChange(false));
      },
    });
  };
}
