"use client";

import { useRef } from "react";
import { useLongPress } from "./useLongPress";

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
 * the press (`styles/hold-to-edit`).
 */
export function useHoldToEdit(
  widget: string,
  onHold: () => void,
  {
    enabled = true,
    through,
  }: {
    enabled?: boolean;
    /** More that stands for its widget, besides `data-hold-through`. */
    through?: string;
  } = {},
) {
  const held = useRef<HTMLElement | null>(null);
  const release = () => {
    held.current?.removeAttribute("data-holding");
    held.current = null;
  };
  const press = useLongPress(
    () => {
      release();
      // A mouse held over text may have started selecting it.
      window.getSelection()?.removeAllRanges();
      onHold();
    },
    { delay: HOLD_MS, mouse: true },
  );

  const { isPressing, ...handlers } = press;

  return {
    ...handlers,
    onPointerDown: (event: React.PointerEvent) => {
      release();
      const target = event.target as Element;
      if (!enabled || event.button !== 0) return;
      const element = target.closest<HTMLElement>(widget);
      if (!element || !event.currentTarget.contains(element)) return;
      const passes = through ? `${THROUGH}, ${through}` : THROUGH;
      if (takesThePress(target, element, passes)) return;
      held.current = element;
      element.setAttribute("data-holding", "");
      press.onPointerDown(event);
    },
    onPointerMove: (event: React.PointerEvent) => {
      press.onPointerMove(event);
      // The press gave up (the pointer moved on): so does the look.
      if (!isPressing()) release();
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
