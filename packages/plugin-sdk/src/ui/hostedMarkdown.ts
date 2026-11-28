import type {
  EditorCommand,
  EditorConnection,
  EditorReferenceSelection,
  EditorReferences,
  EditorSlashCommand,
} from "../types";
import { el, type Field, fieldShell, styled, uiHost } from "./core";
import { markdownEditor } from "./markdown";

type Options = Parameters<typeof markdownEditor>[0] & {
  onEscape?: () => void;
  slashCommands?: (EditorSlashCommand & { run(): void })[];
};
export type EditorReferencePicker = {
  options(): EditorReferences;
  resolve(selection: EditorReferenceSelection): Promise<string>;
  loadMore?(): Promise<void>;
  onBusy?(busy: boolean): void;
};

type MarkdownField = Field<string> & {
  show(): void;
  openReferences(picker: EditorReferencePicker): boolean;
  focusEnd(): void;
  insert(text: string): void;
  focusCode(language: string, fallbackRange?: [number, number]): void;
};

/** Uses Barynt's RichTextEditor and exchanges Markdown with the plugin. */
export function richTextMarkdownEditor(options: Options): MarkdownField {
  const mount = uiHost.richTextMarkdown;
  if (!mount) {
    const field = markdownEditor(options);
    return Object.assign(field, {
      show() {},
      openReferences() {
        return false;
      },
      focusEnd() {
        field.select(field.value.length, field.value.length);
      },
      focusCode(_language: string, range?: [number, number]) {
        if (range) field.select(...range);
        else field.focus();
      },
    });
  }
  styled();
  const slot = el("div", "bui-rich-editor-slot");
  const wrapper = fieldShell(options, slot);
  wrapper.classList.add("bui-rich-editor");
  if (options.actions?.length) {
    const actions = el("div", "bui-rich-editor-actions", ...options.actions);
    wrapper.insertBefore(actions, slot);
  }
  wrapper.querySelector("label")?.addEventListener("click", () => focus());
  let value = options.value ?? "";
  let disabled = false;
  let connection: EditorConnection | undefined;
  let ready = false;
  let last = "";
  const pending: EditorCommand[] = [];
  let referencePicker: EditorReferencePicker | undefined;

  const send = (command: EditorCommand) => {
    if (ready) connection?.command(command);
    else if (connection) pending.push(command);
  };

  const measure = () => {
    if (!connection) return;
    if (!slot.isConnected) {
      connection.close();
      connection = undefined;
      ready = false;
      pending.length = 0;
      last = "";
      referencePicker = undefined;
      return;
    }
    const r = slot.getBoundingClientRect();
    const container = slot
      .closest("dialog, .bui-popover")
      ?.getBoundingClientRect();
    const top = Math.max(0, container?.top ?? 0);
    const bottom = Math.min(
      window.innerHeight,
      container?.bottom ?? window.innerHeight,
    );
    const bounds =
      r.width > 0 && r.bottom > top && r.top < bottom
        ? {
            x: Math.round(r.x),
            y: Math.round(r.y),
            width: Math.round(r.width),
            clipTop: Math.max(0, Math.round(top - r.top)),
            clipBottom: Math.max(0, Math.round(r.bottom - bottom)),
          }
        : null;
    const key = JSON.stringify(bounds);
    if (key !== last) {
      connection.position(bounds);
      last = key;
    }
    requestAnimationFrame(measure);
  };

  async function pickReference(selection: EditorReferenceSelection) {
    const picker = referencePicker;
    if (!picker) return;
    picker.onBusy?.(true);
    try {
      const value = await picker.resolve(selection);
      if (referencePicker === picker) send({ kind: "referenceResult", value });
    } catch {
      if (referencePicker === picker)
        send({ kind: "referenceResult", value: null });
    } finally {
      picker.onBusy?.(false);
    }
  }

  async function moreReferences() {
    const picker = referencePicker;
    if (!picker) return;
    try {
      await picker.loadMore?.();
    } catch {
      // Keep the picker usable with the options it already has.
    } finally {
      if (referencePicker === picker)
        send({ kind: "references", value: picker.options() });
    }
  }

  const show = () => {
    if (connection || !slot.isConnected) return;
    connection = mount(
      {
        label: options.label,
        placeholder: options.placeholder,
        value,
        slashCommands: options.slashCommands?.map(
          ({ id, label, keywords }) => ({ id, label, keywords }),
        ),
      },
      (notice) => {
        switch (notice.kind) {
          case "ready":
            ready = true;
            connection?.command({ kind: "disabled", value: disabled });
            for (const command of pending.splice(0))
              connection?.command(command);
            break;
          case "change":
            value = notice.value;
            options.onInput?.(value);
            break;
          case "height":
            slot.style.height = `${notice.value}px`;
            break;
          case "slash":
            options.slashCommands?.find(({ id }) => id === notice.id)?.run();
            break;
          case "referencePick":
            void pickReference(notice.selection);
            break;
          case "referenceMore":
            void moreReferences();
            break;
          case "escape":
            options.onEscape?.();
            break;
        }
      },
    );
    measure();
  };
  const focus = () => {
    show();
    if (!disabled) send({ kind: "focus" });
  };
  return {
    el: wrapper,
    show,
    openReferences(picker) {
      show();
      if (disabled || !connection) return false;
      referencePicker = picker;
      send({ kind: "references", value: picker.options() });
      return true;
    },
    get value() {
      return value;
    },
    set value(next) {
      value = next;
      send({ kind: "set", value: next });
    },
    get disabled() {
      return disabled;
    },
    set disabled(next) {
      if (disabled === next) return;
      disabled = next;
      if (ready) connection?.command({ kind: "disabled", value: next });
    },
    focus,
    focusEnd() {
      show();
      if (!disabled) send({ kind: "end" });
    },
    insert(text) {
      show();
      if (!disabled) send({ kind: "insert", value: text });
    },
    focusCode(language) {
      show();
      if (!disabled) send({ kind: "code", value: language });
    },
  };
}
