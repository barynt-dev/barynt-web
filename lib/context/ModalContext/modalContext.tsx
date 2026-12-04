"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useSidePanelWidth } from "@/lib/utils/useSidePanelWidth";
import { useSideSpace } from "@/lib/utils/useSideSpace";
import styles from "./modalContext.module.scss";

export interface ModalRenderProps {
  close: () => void;
  /**
   * Changes this modal's options while it's open — placement and width.
   *
   * Meant for content that can switch between two presentations without
   * being reopened. The issue view no longer does that through this path:
   * it lives in the dock (`DockContext`) and lifts itself there instead.
   */
  setOptions: (patch: Partial<ModalOptions>) => void;
}

/**
 * Where the modal sits: `center` as a dialog over the page, `right` as a
 * side panel that sticks to the right edge and runs the full height, `left` the
 * same on the left edge (over the sidebar), `bottom`
 * as a sheet that slides up from the bottom edge (for a phone).
 */
export type ModalPlacement = "center" | "right" | "left" | "bottom";

export interface ModalOptions {
  /** Panel width, e.g. 600 or "80vw". Default: content's base width. */
  width?: number | string;
  /** Allow closing via backdrop click / Escape. Default: true. */
  dismissible?: boolean;
  /** Default: "center". */
  placement?: ModalPlacement;
  /**
   * Removes the top offset — the modal then sits exactly centered.
   *
   * Only relevant with `placement: "center"`. Small dialogs look too low
   * when centered and therefore sit a bit higher by default; large ones
   * make better use of the height once the offset is removed.
   */
  centered?: boolean;
  /**
   * Accessible name of the dialog. Without it the screen reader only
   * announces "dialog" — please pass it localized.
   */
  label?: string;
  /**
   * Runs as soon as the modal is closed — whether via Escape, backdrop, or
   * `close()`. Meant for openers that keep their own state alongside the
   * modal (e.g. a URL parameter) that needs to disappear along with it.
   * `closeModal(id, { silent: true })` skips this call.
   */
  onClose?: () => void;
}

/** Clean up without notifying the opener — see `ModalOptions.onClose`. */
interface CloseOptions {
  silent?: boolean;
}

type ModalContent =
  | React.ReactNode
  | ((props: ModalRenderProps) => React.ReactNode);

interface ModalEntry {
  id: string;
  content: ModalContent;
  options: ModalOptions;
  trigger: Element | null;
}

interface ModalValue {
  /** Renders `content` as a modal. `content` can be a render function that receives `close`. */
  openModal: (content: ModalContent, options?: ModalOptions) => string;
  /** Closes the modal with `id`, or the topmost one without an `id`. */
  closeModal: (id?: string, options?: CloseOptions) => void;
  closeAllModals: () => void;
  /** Carries forward the options of an open modal — see `ModalRenderProps.setOptions`. */
  setModalOptions: (id: string, patch: Partial<ModalOptions>) => void;
}

const Ctx = createContext<ModalValue | null>(null);
const StackCtx = createContext<ModalEntry[] | null>(null);

export function useModal() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useModal must be used within ModalProvider");
  return ctx;
}

/**
 * Whether a modal is currently open.
 *
 * For anything that also listens for Escape and needs to step back: a
 * modal always sits on top, so the key belongs to it. The dock panel uses
 * this — otherwise Escape would close the panel underneath the dialog
 * instead of the dialog.
 */
export function useHasOpenModal() {
  return (useContext(StackCtx)?.length ?? 0) > 0;
}

/**
 * How many modals are open. Something that is no modal but lays itself over
 * the page (the add-widget panel) sits above the ones open when it came —
 * modals take every second layer for that, see the overlay's `zIndex`.
 */
export function useModalDepth() {
  return useContext(StackCtx)?.length ?? 0;
}

/**
 * Settings that stand beside the page (a widget's): the page stays in reach
 * there, so a click on another part of it swaps them — `swap()` closes
 * every one opened through here before the next opens. Opened from inside
 * them (a group's member), they stack as usual.
 */
export function useSideModals() {
  const { openModal, closeModal } = useModal();
  const ids = useRef<string[]>([]);
  // Stable, so leaving edit mode can close them from an effect.
  const side = useMemo(
    () => ({
      open: (content: ModalContent, options?: ModalOptions) => {
        const id = openModal(content, options);
        ids.current.push(id);
        return id;
      },
      /** Closes every one opened through here (also: edit mode ended). */
      swap: () => {
        for (const id of ids.current.splice(0).reverse())
          closeModal(id, { silent: true });
      },
    }),
    [openModal, closeModal],
  );
  // They belong to the page that opened them: leaving it (another tab, the
  // board) takes them along.
  useEffect(() => side.swap, [side]);
  return side;
}

/** Where the topmost open modal sits, if one is open. */
export function useTopModalPlacement(): ModalPlacement | undefined {
  const top = useContext(StackCtx)?.at(-1);
  return top && (top.options.placement ?? "center");
}

export function ModalProvider({ children }: { children: React.ReactNode }) {
  const [stack, setStack] = useState<ModalEntry[]>([]);
  // Mirror of the stack: `onClose` handlers are allowed to close further,
  // synchronously, and for that the current state must already be settled
  // before the next render.
  const stackRef = useRef<ModalEntry[]>(stack);
  const counter = useRef(0);

  const commit = useCallback((next: ModalEntry[]) => {
    stackRef.current = next;
    setStack(next);
  }, []);

  const closeModal = useCallback(
    (id?: string, options?: CloseOptions) => {
      const current = stackRef.current;
      const entry = id ? current.find((m) => m.id === id) : current.at(-1);
      if (!entry) return;
      // Update the stack first, then notify: an `onClose` that itself
      // closes something (URL sync) would no longer find the entry
      // otherwise.
      commit(current.filter((m) => m.id !== entry.id));
      if (!options?.silent) entry.options.onClose?.();
    },
    [commit],
  );

  const closeAllModals = useCallback(() => {
    const current = stackRef.current;
    commit([]);
    for (const entry of current) entry.options.onClose?.();
  }, [commit]);

  const setModalOptions = useCallback(
    (id: string, patch: Partial<ModalOptions>) => {
      commit(
        stackRef.current.map((entry) =>
          entry.id === id
            ? { ...entry, options: { ...entry.options, ...patch } }
            : entry,
        ),
      );
    },
    [commit],
  );

  const openModal = useCallback(
    (content: ModalContent, options: ModalOptions = {}) => {
      const id = `modal-${++counter.current}`;
      commit([
        ...stackRef.current,
        { id, content, options, trigger: document.activeElement },
      ]);
      return id;
    },
    [commit],
  );

  // Escape only closes the topmost (not explicitly non-dismissible) modal in the stack.
  useEffect(() => {
    if (stack.length === 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const top = stack[stack.length - 1];
      if (top.options.dismissible === false) return;
      e.stopPropagation();
      closeModal(top.id);
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [stack, closeModal]);

  return (
    <Ctx.Provider
      value={{ openModal, closeModal, closeAllModals, setModalOptions }}
    >
      <StackCtx.Provider value={stack}>{children}</StackCtx.Provider>
    </Ctx.Provider>
  );
}

/**
 * Renders the modal stack. Must be placed exactly once below the
 * `ModalProvider` — and specifically at the spot in the React tree whose
 * contexts the modal content should see (e.g. below the
 * `NextIntlClientProvider`).
 *
 * Reason: `createPortal` only moves the DOM node to `document.body`;
 * context resolution keeps following the React tree. If the provider
 * rendered the stack itself, the content would hang off its position —
 * above all the providers that only get set up in deeper layouts.
 */
export function ModalOutlet() {
  const stack = useContext(StackCtx);
  const { closeModal, setModalOptions } = useModal();

  // Also the SSR guard for createPortal: on the server the stack is always empty.
  if (!stack || stack.length === 0) return null;

  return createPortal(
    stack.map((modal, index) => (
      <ModalFrame
        key={modal.id}
        modal={modal}
        index={index}
        onClose={() => closeModal(modal.id)}
        onSetOptions={(patch) => setModalOptions(modal.id, patch)}
      />
    )),
    document.body,
  );
}

function ModalFrame({
  modal,
  index,
  onClose,
  onSetOptions,
}: {
  modal: ModalEntry;
  index: number;
  onClose: () => void;
  onSetOptions: (patch: Partial<ModalOptions>) => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const dismissible = modal.options.dismissible !== false;
  const placement = modal.options.placement ?? "center";
  // A panel on the left stands beside an expanded issue window.
  useSideSpace(panelRef, placement === "left");
  const centered = modal.options.centered === true;
  const cx = (...names: (string | false)[]) => names.filter(Boolean).join(" ");
  // A side panel can be dragged wider or narrower at its inner edge.
  const side = placement === "left" || placement === "right";
  const [ownW, setOwnW] = useState<number | null>(null);
  // On the left it stands where the add-widget panel does, as wide as it,
  // whichever of them was dragged (`useSidePanelWidth`).
  const [sharedW, setSharedW] = useSidePanelWidth();
  const left = placement === "left";
  const dragW = left ? sharedW : ownW;
  const setDragW = left ? setSharedW : setOwnW;
  const clampW = (w: number) =>
    Math.round(
      Math.min(Math.max(w, 320), Math.min(960, window.innerWidth - 64)),
    );
  const dragTo = (clientX: number) => {
    const rect = panelRef.current?.getBoundingClientRect();
    setDragW(
      clampW(
        placement === "left"
          ? clientX - (rect?.left ?? 0)
          : (rect?.right ?? window.innerWidth) - clientX,
      ),
    );
  };

  useEffect(() => {
    // Only step in if the content hasn't already focused something itself
    // (e.g. via `autoFocus` on the title field) — otherwise the panel focus
    // would immediately steal it back from the input.
    const panel = panelRef.current;
    if (panel && !panel.contains(document.activeElement))
      panel.focus({ preventScroll: true });

    const trigger = modal.trigger;
    return () => {
      // Without scrolling to it: the page may have moved on since (a widget
      // further down clicked while settings stood beside it), and the focus
      // coming back must not drag it back up.
      if (trigger instanceof HTMLElement)
        trigger.focus({ preventScroll: true });
    };
  }, [modal.trigger]);

  return (
    <div
      className={cx(
        styles.overlay,
        placement === "right" && styles.right,
        placement === "left" && styles.left,
        placement === "bottom" && styles.bottom,
        centered && styles.centered,
      )}
      // Every second layer: the one between is for a panel opened on top
      // of this modal (`useModalDepth`).
      style={{ zIndex: `calc(var(--z-overlay) + ${index * 2})` }}
    >
      <button
        type="button"
        className={styles.backdrop}
        aria-label="Close"
        onClick={() => dismissible && onClose()}
      />
      <div
        ref={panelRef}
        className={cx(
          styles.comp,
          placement === "right" && styles.right,
          placement === "left" && styles.left,
          placement === "bottom" && styles.bottom,
        )}
        role="dialog"
        aria-modal="true"
        aria-label={modal.options.label}
        tabIndex={-1}
        data-resized={dragW !== null || undefined}
        style={
          dragW !== null
            ? { width: dragW }
            : modal.options.width
              ? { width: modal.options.width }
              : undefined
        }
      >
        {typeof modal.content === "function"
          ? modal.content({ close: onClose, setOptions: onSetOptions })
          : modal.content}
        {side && (
          // biome-ignore lint/a11y/useSemanticElements: a draggable separator
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize"
            aria-valuenow={dragW ?? undefined}
            aria-valuemin={320}
            aria-valuemax={960}
            tabIndex={0}
            className={styles.resize}
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              if (event.currentTarget.hasPointerCapture(event.pointerId))
                dragTo(event.clientX);
            }}
            onKeyDown={(event) => {
              if (event.key !== "ArrowLeft" && event.key !== "ArrowRight")
                return;
              event.preventDefault();
              const w = panelRef.current?.offsetWidth ?? 0;
              const grow =
                (event.key === "ArrowRight") === (placement === "left");
              setDragW(clampW(w + (grow ? 24 : -24)));
            }}
          />
        )}
      </div>
    </div>
  );
}
