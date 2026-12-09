"use client";

import { useRef } from "react";
import type { DragPointer } from "@/lib/utils/pointerDrag";
import { useLongPress } from "@/lib/utils/useLongPress";

/** Long enough that a slow click never counts. */
const HOLD_MS = 800;
/**
 * Whatever reacts to a press itself — controls, links, rows, editors. There
 * a hold belongs to it, however long.
 */
const INTERACTIVE = [
  "a",
  "button",
  "input",
  "textarea",
  "select",
  "label",
  "summary",
  "tr",
  "[contenteditable]",
  "[tabindex]",
  "[role='button']",
  "[role='tab']",
  "[role='radio']",
  "[role='option']",
  "[role='listbox']",
  "[data-editor-frame]",
  "[data-editor-floating]",
].join(", ");

/**
 * Marks something that looks pressable but stands for its widget, so holding
 * it counts, like a number's link over the whole tile.
 */
const THROUGH = "[data-hold-through]";

function takesThePress(target: Element, widget: Element, through: string) {
  // Before the focus check: a tab keeps the focus after a click.
  if (target.closest(through)) return false;
  // Typing somewhere: the press places the cursor or selects.
  if (target === document.activeElement && target !== widget) return true;
  const control = target.closest(INTERACTIVE);
  // Only inside the widget: a dialog around it is focusable too.
  return !!control && control !== widget && widget.contains(control);
}

/**
 * Holding a widget down opens edit mode, with a mouse as with a finger —
 * on the dashboard and on an issue. Spread the handlers onto the element
 * around the widgets: `widget` names which of its descendants count. The
 * held one carries `data-holding`, which CSS shows as it giving way under
 * the press (`./hold-to-edit.scss`).
 */
export function useHoldToEdit(
  widget: string,
  onHold: (widget: HTMLElement, pointer: DragPointer) => void,
  {
    enabled = true,
    through,
  }: {
    enabled?: boolean;
    /** More that stands for its widget, besides `data-hold-through`. */
    through?: string;
  } = {},
) {
  const held = useRef<{ element: HTMLElement; pointer: DragPointer } | null>(
    null,
  );
  const release = () => {
    held.current?.element.removeAttribute("data-holding");
    held.current = null;
  };
  const press = useLongPress(
    () => {
      const press = held.current;
      release();
      if (!enabled || !press?.element.isConnected) return;
      // A mouse held over text may have started selecting it.
      window.getSelection()?.removeAllRanges();
      onHold(press.element, press.pointer);
    },
    { delay: HOLD_MS, mouse: true },
  );

  const { isPressing, ...handlers } = press;

  return {
    ...handlers,
    onPointerDown: (event: React.PointerEvent) => {
      release();
      const target = event.target as Element;
      if (!enabled || event.button !== 0 || !event.isPrimary) return;
      const element = target.closest<HTMLElement>(widget);
      if (!element || !event.currentTarget.contains(element)) return;
      const passes = through ? `${THROUGH}, ${through}` : THROUGH;
      if (takesThePress(target, element, passes)) return;
      const { clientX, clientY, pointerId, pointerType } = event;
      held.current = {
        element,
        pointer: { clientX, clientY, pointerId, pointerType },
      };
      element.setAttribute("data-holding", "");
      press.onPointerDown(event);
    },
    onDragStartCapture: (event: React.DragEvent) => {
      if (held.current) event.preventDefault();
    },
    onPointerMove: (event: React.PointerEvent) => {
      const active = held.current;
      if (!active || active.pointer.pointerId !== event.pointerId) return;
      press.onPointerMove(event);
      // The press gave up (the pointer moved on): so does the look.
      if (!isPressing()) release();
      else {
        active.pointer = {
          ...active.pointer,
          clientX: event.clientX,
          clientY: event.clientY,
        };
      }
    },
    onPointerUp: () => {
      press.onPointerUp();
      release();
    },
    onPointerCancel: () => {
      press.onPointerCancel();
      release();
    },
    onPointerLeave: () => {
      press.onPointerCancel();
      release();
    },
  };
}
