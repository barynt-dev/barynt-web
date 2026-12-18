"use client";

import { Icon } from "@iconify/react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import styles from "./copyField.module.scss";

interface CopyFieldProps {
  /** The value being copied — and that must be readable. */
  value: string;
  /** Label for the button, localized. */
  copyLabel: string;
  /** Short visible label when the field already names the value above it. */
  buttonText?: string;
  /** Confirmation after copying, localized. */
  copiedLabel: string;
  /** Said when the clipboard refuses — for a value that matters, like a
   *  secret shown once. Without it a failure stays silent. */
  failedLabel?: string;
}

/**
 * A value to take with you: visible, selectable, with a button to copy it.
 *
 * Not an input field — there's nothing to type here. The text still stays
 * selectable so copying by hand also works when the Clipboard API is
 * unavailable (insecure context, denied permission).
 */
export function CopyField({
  value,
  copyLabel,
  buttonText,
  copiedLabel,
  failedLabel,
}: CopyFieldProps) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const valueRef = useRef<HTMLElement>(null);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setFailed(false);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // No access to the clipboard (insecure context, denied permission):
      // the value is selected for copying by hand, and — if the caller
      // wants it — said so.
      const node = valueRef.current;
      if (node) window.getSelection()?.selectAllChildren(node);
      setFailed(true);
    }
  };

  return (
    <div className={styles.wrap}>
      <div className={styles.root}>
        <code ref={valueRef} className={styles.value}>
          {value}
        </code>
        <Button
          variant="elevated"
          size="sm"
          type="button"
          className={styles.button}
          onClick={copy}
          aria-label={copied ? copiedLabel : copyLabel}
          icon={
            <Icon icon={copied ? "lucide:check" : "lucide:copy"} width={14} />
          }
        >
          {copied ? copiedLabel : (buttonText ?? copyLabel)}
        </Button>
      </div>
      {failed && failedLabel && (
        <p className={styles.failed} role="alert">
          {failedLabel}
        </p>
      )}
    </div>
  );
}
