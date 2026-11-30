"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { SegmentedControl } from "@/components/ui/atoms/SegmentedControl/SegmentedControl";
import { ACCENTS, type WidgetAccent } from "@/features/dashboard/widgets";
import widgetStyles from "../Widget/widget.module.scss";
import styles from "../WidgetSettings/widgetSettings.module.scss";

export type ColorPart = "accent" | "titleColor" | "iconColor" | "textColor";

interface Props {
  /** The parts that take a colour, in the order shown. */
  parts: readonly ColorPart[];
  value: Partial<Record<ColorPart, WidgetAccent>>;
  onChange: (part: ColorPart, color: WidgetAccent | undefined) => void;
  /** The accent a widget has without choosing one, shown as picked. */
  accentFallback: WidgetAccent;
  /** Own names for single parts. */
  labels?: Partial<Record<ColorPart, string>>;
}

/**
 * One palette for all of a widget's colours: the buttons above it say which
 * part it paints. Shared by the dashboard's widgets and an issue's.
 */
export function ColorParts({
  parts,
  value,
  onChange,
  accentFallback,
  labels,
}: Props) {
  const t = useTranslations("widgets");
  const [selected, setSelected] = useState<ColorPart>(parts[0]);
  const part = parts.includes(selected) ? selected : parts[0];
  const color = value[part] ?? (part === "accent" ? accentFallback : undefined);

  return (
    <fieldset className={styles.field}>
      <legend className={styles.label}>{t("colors")}</legend>
      <SegmentedControl
        variant="surface"
        value={part}
        onChange={(next) => setSelected(next as ColorPart)}
        items={parts.map((id) => ({
          value: id,
          label: labels?.[id] ?? t(`color_${id}`),
          // A part that has a colour of its own shows it as a dot.
          icon: value[id] && (
            <span
              className={`${styles.partDot} ${widgetStyles.accent}`}
              data-accent={value[id]}
              aria-hidden="true"
            />
          ),
        }))}
      />
      <div className={styles.swatches}>
        {ACCENTS.map((accent) => (
          <button
            key={accent}
            type="button"
            className={`${styles.swatch} ${widgetStyles.accent}`}
            data-accent={accent}
            aria-pressed={color === accent}
            aria-label={t(`accent_${accent}`)}
            title={t(`accent_${accent}`)}
            // A single part goes back to following the widget with a
            // second click on its colour; the accent always has one.
            onClick={() =>
              onChange(
                part,
                part !== "accent" && value[part] === accent
                  ? undefined
                  : accent,
              )
            }
          />
        ))}
      </div>
    </fieldset>
  );
}
