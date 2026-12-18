"use client";

import { Icon } from "@iconify/react";
import { useState } from "react";
import { InlinePicker } from "@/components/ui/atoms/InlinePicker/InlinePicker";
import {
  type ISelectItem,
  SelectMenu,
} from "@/components/ui/atoms/SelectMenu/SelectMenu";
import { Button, type ButtonSize } from "../Button/Button";
import button from "../Button/button.module.scss";
import styles from "./splitButton.module.scss";

interface SplitButtonProps {
  /** The main action — what a plain click does. */
  label: string;
  onClick: () => void;
  /** The other ways to do it, behind the arrow. */
  items: ISelectItem[];
  onPick: (value: string | number | null) => void;
  /** Accessible name of the arrow, e.g. "More ways to save". */
  menuLabel: string;
  disabled?: boolean;
  size?: ButtonSize;
  variant?: "primary" | "elevated" | "outline";
}

/**
 * A button with a second half that opens its alternatives — "Save", and
 * behind the arrow "Save for everyone", "Save as new view". Same height and
 * radius as `Button`; the two halves read as one control.
 */
export function SplitButton({
  label,
  onClick,
  items,
  onPick,
  menuLabel,
  disabled = false,
  size = "md",
  variant = "primary",
}: SplitButtonProps) {
  const [open, setOpen] = useState(false);
  return (
    <span
      className={[button.btn, button[size], button[variant], styles.split].join(
        " ",
      )}
      data-variant={variant}
      aria-disabled={disabled || undefined}
    >
      <Button
        variant="ghost"
        size={size}
        type="button"
        className={styles.main}
        onClick={onClick}
        disabled={disabled}
      >
        {label}
      </Button>
      <InlinePicker
        open={open}
        onOpenChange={setOpen}
        width={240}
        align="end"
        title={menuLabel}
        trigger={
          <Button
            variant="ghost"
            size={size}
            type="button"
            className={styles.more}
            aria-expanded={open}
            aria-label={menuLabel}
            title={menuLabel}
            disabled={disabled}
          >
            <Icon icon="lucide:chevron-down" width={16} />
          </Button>
        }
      >
        {(close) => (
          <SelectMenu
            items={items}
            value={null}
            onPick={(value) => {
              close();
              onPick(value);
            }}
            onClose={close}
          />
        )}
      </InlinePicker>
    </span>
  );
}
