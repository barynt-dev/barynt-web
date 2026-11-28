"use client";

import type {
  EditorBounds,
  EditorCommand,
  EditorNotice,
  EditorSlashCommand,
} from "@barynt/plugin-sdk";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import type { RichTextEditorHandle } from "@/components/ui/layout/RichTextEditor/RichTextEditor";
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

export function HostedMarkdownEditor({
  model,
  notice,
  register,
}: {
  model: HostedEditorState;
  notice: (notice: EditorNotice) => void;
  register: (run: (command: EditorCommand) => void) => void;
}) {
  const editor = useRef<RichTextEditorHandle>(null);
  const shell = useRef<HTMLDivElement>(null);
  const [disabled, setDisabled] = useState(false);
  const [document] = useState(() => editorDocument(model.value));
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
        value={document}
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
    </div>
  );
}
