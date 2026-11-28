"use client";

import type {
  EditorBounds,
  EditorCommand,
  EditorNotice,
  EditorReferences,
  EditorSlashCommand,
} from "@barynt/plugin-sdk";
import type { ReferenceElement } from "@floating-ui/dom";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ReferencePicker } from "@/components/ui/layout/RichTextEditor/components/LinkForm/ReferencePicker";
import type { RichTextEditorHandle } from "@/components/ui/layout/RichTextEditor/RichTextEditor";
import editorStyles from "@/components/ui/layout/RichTextEditor/richTextEditor.module.scss";
import { useFloatingPosition } from "@/components/ui/layout/RichTextEditor/useFloatingPosition";
import { fromMarkdown, toMarkdown } from "@/lib/richtext";
import type { PMNode } from "@/lib/richtext/types";
import styles from "./pluginFrame.module.scss";

const RichTextEditor = dynamic(
  () =>
    import("@/components/ui/layout/RichTextEditor/RichTextEditor").then(
      (module) => module.RichTextEditor,
    ),
  { ssr: false },
);

export interface HostedEditorState {
  id: number;
  label: string;
  placeholder?: string;
  value: string;
  bounds: EditorBounds | null;
  slashCommands?: EditorSlashCommand[];
}

function editorDocument(source: string) {
  const doc = fromMarkdown(source);
  // Text from an untrusted plugin must not fetch an image in Barynt's document.
  const withoutImages = (nodes: PMNode[]): PMNode[] =>
    nodes.flatMap((node) => {
      if (node.type === "image") {
        const alt = node.attrs?.alt;
        return typeof alt === "string" && alt
          ? [{ type: "text", text: alt }]
          : [];
      }
      return [
        {
          ...node,
          ...(node.content && { content: withoutImages(node.content) }),
        },
      ];
    });
  return {
    ...doc,
    ...(doc.content && { content: withoutImages(doc.content) }),
  };
}

type ReferencePopup = {
  anchor: ReferenceElement;
  data: EditorReferences;
  pending?: "more" | "pick";
  failed?: boolean;
};

export function HostedMarkdownEditor({
  model,
  notice,
  register,
}: {
  model: HostedEditorState;
  notice: (notice: EditorNotice) => void;
  register: (run: (command: EditorCommand) => void) => void;
}) {
  const t = useTranslations("editor");
  const editor = useRef<RichTextEditorHandle>(null);
  const [popup, setPopup] = useState<ReferencePopup | null>(null);
  const popupRef = useRef<ReferencePopup | null>(null);
  const updatePopup = (next: ReferencePopup | null) => {
    popupRef.current = next;
    setPopup(next);
  };
  const closePopup = () => {
    updatePopup(null);
    editor.current?.focus();
  };
  const referencePosition = useFloatingPosition(popup?.anchor ?? null, popup);
  const referenceAnchor = popup?.anchor;
  const { floatingRef, style } = referencePosition;
  useEffect(() => {
    if (referenceAnchor && style.visibility === "visible")
      floatingRef.current?.querySelector<HTMLInputElement>("input")?.focus();
  }, [referenceAnchor, floatingRef, style.visibility]);
  const shell = useRef<HTMLDivElement>(null);
  const [disabled, setDisabled] = useState(false);
  const [initialDoc] = useState(() => editorDocument(model.value));
  const callbacks = useRef({ notice, register });
  callbacks.current = { notice, register };
  const visible = model.bounds !== null;

  useEffect(() => {
    const node = shell.current;
    if (!node || !visible) return;
    let previous = 0;
    const observe = new ResizeObserver(() => {
      const height = Math.min(
        800,
        Math.max(96, Math.ceil(node.getBoundingClientRect().height)),
      );
      if (height !== previous) {
        previous = height;
        callbacks.current.notice({ kind: "height", value: height });
      }
    });
    observe.observe(node);
    return () => observe.disconnect();
  }, [visible]);

  useEffect(() => {
    const node = shell.current;
    if (!node) return;
    const handleEscape = (event: KeyboardEvent) => {
      // ProseMirror may prevent the default even when it leaves Escape free to bubble.
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      callbacks.current.notice({ kind: "escape" });
    };
    node.addEventListener("keydown", handleEscape);
    return () => node.removeEventListener("keydown", handleEscape);
  }, []);

  return (
    <div
      ref={shell}
      className={styles.hostedEditor}
      data-plugin-rich-editor
      aria-disabled={disabled}
      style={
        model.bounds
          ? {
              left: model.bounds.x,
              top: model.bounds.y,
              width: model.bounds.width,
              ...(model.bounds.clipTop || model.bounds.clipBottom
                ? {
                    clipPath: `inset(${model.bounds.clipTop}px 0 ${model.bounds.clipBottom}px)`,
                  }
                : {}),
            }
          : { visibility: "hidden", width: 1 }
      }
    >
      <RichTextEditor
        ref={editor}
        label={model.label}
        placeholder={model.placeholder}
        value={initialDoc}
        allowImages={false}
        portableMarkdown
        slashCommands={model.slashCommands}
        onSlashCommand={(id) => notice({ kind: "slash", id })}
        onReady={() => {
          callbacks.current.register((command) => {
            switch (command.kind) {
              case "end":
              case "focus":
                if (shell.current?.style.visibility !== "hidden")
                  editor.current?.focus(
                    command.kind === "end" ? "end" : undefined,
                  );
                break;
              case "set":
                editor.current?.replaceDocument(editorDocument(command.value));
                break;
              case "insert":
                if (shell.current?.style.visibility !== "hidden")
                  editor.current?.insertDocument(editorDocument(command.value));
                break;
              case "code":
                if (shell.current?.style.visibility !== "hidden")
                  editor.current?.focusCode(command.value);
                break;
              case "references": {
                const previous = popupRef.current;
                const anchor =
                  previous?.anchor ?? editor.current?.cursorAnchor();
                if (anchor && shell.current?.style.visibility !== "hidden")
                  updatePopup({ anchor, data: command.value });
                break;
              }
              case "referenceResult": {
                const previous = popupRef.current;
                if (previous?.pending !== "pick") break;
                if (command.value === null) {
                  updatePopup({
                    ...previous,
                    pending: undefined,
                    failed: true,
                  });
                } else {
                  updatePopup(null);
                  editor.current?.insertDocument(editorDocument(command.value));
                }
                break;
              }
              case "disabled":
                setDisabled(command.value);
                editor.current?.setDisabled(command.value);
                break;
            }
          });
          callbacks.current.notice({ kind: "ready" });
        }}
        onChange={(value) =>
          notice({
            kind: "change",
            value: toMarkdown(value, { standardLinks: true }),
          })
        }
      />
      {popup &&
        createPortal(
          <>
            <button
              type="button"
              className={editorStyles.floatingBackdrop}
              data-editor-floating
              aria-label={t("close")}
              onMouseDown={(event) => event.preventDefault()}
              onClick={closePopup}
            />
            <div
              className={editorStyles.floatingLayer}
              data-editor-floating
              data-plugin-rich-editor
              ref={referencePosition.floatingRef}
              style={referencePosition.style}
            >
              <ReferencePicker
                data={popup.data}
                busy={Boolean(popup.pending)}
                failed={Boolean(popup.failed)}
                onClose={closePopup}
                onPick={(selection) => {
                  updatePopup({ ...popup, pending: "pick", failed: false });
                  notice({ kind: "referencePick", selection });
                }}
                onMore={() => {
                  updatePopup({ ...popup, pending: "more" });
                  notice({ kind: "referenceMore" });
                }}
              />
            </div>
          </>,
          document.body,
        )}
    </div>
  );
}
