import { append, type Child, el, kitText, nextId, styled } from "./core";
import { button } from "./inputs";

// The UI kit's overlays (BARY-206). A dialog inside the plugin's frame —
// the sandbox blocks `alert()` and `confirm()`, so `confirm` is here too.

export interface Dialog {
  el: HTMLDialogElement;
  open(): void;
  close(): void;
}

/** A dialog over the frame, with a title, content and buttons. Escape and
 *  the ✕ close it; focus stays inside while it's open. */
export function dialog(options: {
  title: string;
  size?: "wide";
  content?: Child[];
  actions?: Child[];
  onClose?: () => void;
}): Dialog {
  styled();
  const id = nextId();
  const node = el("dialog", "bui-dialog");
  if (options.size) node.dataset.size = options.size;
  node.setAttribute("aria-labelledby", id);
  const title = el("h2", "bui-dialog-title", options.title);
  title.id = id;
  const close = button({
    label: kitText("close"),
    variant: "ghost",
    size: "sm",
    icon: "x",
    iconOnly: true,
    onClick: () => node.close(),
  });
  node.append(el("div", "bui-dialog-head", title, close));
  const body = el("div", "bui-dialog-body");
  append(body, options.content ?? []);
  node.append(body);
  if (options.actions?.length)
    node.append(el("div", "bui-dialog-foot", ...options.actions));
  node.addEventListener("close", () => {
    // A close event can arrive after the dialog has already been reopened.
    if (node.open || !node.isConnected) return;
    node.remove();
    options.onClose?.();
  });
  return {
    el: node,
    open() {
      if (!node.isConnected) document.body.append(node);
      node.showModal();
    },
    close: () => node.close(),
  };
}

/** Opens non-modal content beside its trigger, even inside a scrolling list. */
export function popover(options: {
  anchor: HTMLElement;
  label: string;
  content: Child[];
  onClose?: () => void;
}): { el: HTMLElement; close(restoreFocus?: boolean): void } {
  styled();
  const { anchor } = options;
  const doc = anchor.ownerDocument;
  const view = doc.defaultView;
  const node = el("div", "bui-popover", ...options.content);
  node.id = nextId();
  node.setAttribute("role", "dialog");
  node.setAttribute("aria-label", options.label);
  anchor.after(node);
  anchor.setAttribute("aria-controls", node.id);
  anchor.setAttribute("aria-expanded", "true");

  if (typeof node.showPopover === "function") {
    node.setAttribute("popover", "manual");
    node.showPopover();
  }

  function position() {
    if (!view) return;
    const { top, right, bottom } = anchor.getBoundingClientRect();
    const gap = 8;
    const width = doc.documentElement.clientWidth || view.innerWidth;
    const height = doc.documentElement.clientHeight || view.innerHeight;
    const below = height - bottom - 2 * gap;
    const above = top - 2 * gap;
    const fitsBelow = below >= node.scrollHeight || below >= above;
    node.style.maxHeight = `${Math.max(0, fitsBelow ? below : above)}px`;
    node.style.left = `${Math.max(gap, Math.min(right - node.offsetWidth, width - node.offsetWidth - gap))}px`;
    node.style.top = `${fitsBelow ? bottom + gap : Math.max(gap, top - gap - node.offsetHeight)}px`;
  }

  function outside(event: Event) {
    const path = event.composedPath();
    if (!path.includes(node) && !path.includes(anchor)) close();
  }

  function handleEscape(event: KeyboardEvent) {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    event.preventDefault();
    event.stopPropagation();
    close(true);
  }

  const visibility =
    typeof IntersectionObserver === "function"
      ? new IntersectionObserver(([entry]) => {
          if (!entry.isIntersecting) close();
        })
      : undefined;

  const resize =
    typeof ResizeObserver === "function"
      ? new ResizeObserver(position)
      : undefined;
  let closed = false;
  function close(restoreFocus = false) {
    if (closed) return;
    closed = true;
    doc.removeEventListener("pointerdown", outside, true);
    doc.removeEventListener("focusin", outside);
    doc.removeEventListener("keydown", handleEscape);
    view?.removeEventListener("scroll", position, true);
    view?.removeEventListener("resize", position);
    visibility?.disconnect();
    resize?.disconnect();
    node.remove();
    anchor.removeAttribute("aria-controls");
    anchor.setAttribute("aria-expanded", "false");
    options.onClose?.();
    if (restoreFocus) anchor.focus({ preventScroll: true });
  }

  position();
  visibility?.observe(anchor);
  resize?.observe(node);
  doc.addEventListener("pointerdown", outside, true);
  doc.addEventListener("focusin", outside);
  doc.addEventListener("keydown", handleEscape);
  view?.addEventListener("scroll", position, true);
  view?.addEventListener("resize", position);
  return { el: node, close };
}

/** Asks before something that can't be undone. Resolves `true` on the
 *  confirming button, `false` on cancel, Escape or ✕. */
export function confirm(options: {
  title: string;
  text?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** A red button: deleting, removing. */
  danger?: boolean;
}): Promise<boolean> {
  return new Promise((resolve) => {
    let answer = false;
    const d = dialog({
      title: options.title,
      content: options.text ? [options.text] : [],
      actions: [
        button({
          label: options.cancelLabel ?? kitText("cancel"),
          variant: "secondary",
          onClick: () => d.close(),
        }),
        button({
          label: options.confirmLabel ?? "OK",
          variant: options.danger ? "danger" : "primary",
          onClick: () => {
            answer = true;
            d.close();
          },
        }),
      ],
      onClose: () => resolve(answer),
    });
    d.open();
  });
}
