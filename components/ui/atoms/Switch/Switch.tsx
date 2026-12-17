"use client";

import styles from "./switch.module.scss";

/**
 * The accent a switch shows when on — the app's own colours, never a free
 * value, so every switch stays in the palette. `primary` is the default and
 * right almost everywhere; the others are for a switch whose meaning has a
 * colour of its own (a dangerous setting, a status).
 */
export const SWITCH_COLORS = [
  "primary",
  "secondary",
  "tertiary",
  "success",
  "warning",
  "danger",
  "info",
] as const;
export type SwitchColor = (typeof SWITCH_COLORS)[number];

interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /**
   * What the switch controls — visible next to it, or, in a table with
   * column headers, screen-reader only (`labelHidden`).
   */
  label: string;
  labelHidden?: boolean;
  disabled?: boolean;
  id?: string;
  /** The accent when on (default `primary`). */
  color?: SwitchColor;
}

/**
 * A two-state switch: on or off, effective immediately.
 *
 * It deliberately has no "Save" — a switch whose position only takes effect
 * after pressing a button shows something incorrect in the meantime.
 * Whoever sets it writes in the same motion.
 *
 * Underneath sits a real checkbox: keyboard, focus, and screen reader
 * support all come from it, only the track with the knob on top is visible.
 * `role="switch"` announces "on/off" rather than "selected/not selected" —
 * same element, the more fitting announcement.
 *
 * The look is the chips' "tone on tone": a track tinted in the accent and a
 * solid knob in it, rather than a block of full colour.
 */
export function Switch({
  checked,
  onChange,
  label,
  labelHidden = false,
  disabled = false,
  id,
  color = "primary",
}: SwitchProps) {
  return (
    <label
      className={styles.root}
      data-color={color === "primary" ? undefined : color}
      data-disabled={disabled || undefined}
    >
      <input
        id={id}
        type="checkbox"
        role="switch"
        // Belt and braces: the checkbox already carries its state on its
        // own. `role="switch"` still expects it explicitly per ARIA, and
        // the two can't contradict each other — they come from the same prop.
        aria-checked={checked}
        className={styles.input}
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className={styles.track} aria-hidden>
        <span className={styles.knob} />
      </span>
      <span className={labelHidden ? styles.hiddenLabel : styles.label}>
        {label}
      </span>
    </label>
  );
}
