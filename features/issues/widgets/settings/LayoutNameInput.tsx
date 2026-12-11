"use client";

import { useRef } from "react";
import { ISSUE_LAYOUT_TAB_NAME_MAX } from "@/features/issues/widgets/model/issue-layout";

/**
 * Inline editor for a name in the issue layout (a tab, a property group).
 * Enter or leaving the field keeps the value, Escape cancels. It stops key
 * and pointer events so they neither trigger shortcuts nor start a drag.
 */
export function LayoutNameInput({
  initial,
  placeholder,
  label,
  className,
  onDone,
}: {
  initial: string;
  placeholder: string;
  label: string;
  className?: string;
  /** The new name, or `undefined` when the edit was cancelled. */
  onDone: (name?: string) => void;
}) {
  const done = useRef(false);
  const finish = (name?: string) => {
    if (done.current) return;
    done.current = true;
    onDone(name);
  };
  return (
    <span className={className}>
      <input
        // Opened on purpose by a double-click, F2 or the edit button.
        // biome-ignore lint/a11y/noAutofocus: the user asked to edit here
        autoFocus
        defaultValue={initial}
        placeholder={placeholder}
        aria-label={label}
        maxLength={ISSUE_LAYOUT_TAB_NAME_MAX}
        size={Math.max(6, (initial || placeholder).length)}
        onFocus={(event) => event.currentTarget.select()}
        onPointerDown={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Enter") finish(event.currentTarget.value);
          if (event.key === "Escape") finish();
        }}
        onBlur={(event) => finish(event.currentTarget.value)}
      />
    </span>
  );
}
