"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { SegmentedControl } from "@/components/ui/atoms/SegmentedControl/SegmentedControl";
import { PART_COLORS, type PartColor } from "@/features/dashboard/widgets";
import widgetStyles from "../Widget/widget.module.scss";
import styles from "../WidgetSettings/widgetSettings.module.scss";

export type ColorPart =
  | "accent"
  | "backgroundColor"
  | "gradientColor"
  | "titleColor"
  | "iconColor"
  | "textColor"
  /** An issue's progress or time-left bar. */
  | "barColor";

/** What picking a colour changes. The accent colours the whole widget, so it
 *  takes every single part back with it. */
export function colorPatch(
  part: ColorPart,
  color: PartColor | undefined,
): Partial<Record<ColorPart, PartColor | undefined>> {
  if (part !== "accent") return { [part]: color };
  return {
    accent: color,
    backgroundColor: undefined,
    gradientColor: undefined,
    titleColor: undefined,
    iconColor: undefined,
    textColor: undefined,
  };
}

interface Props {
  /** The parts that take a colour, in the order shown. */
  parts: readonly ColorPart[];
  value: Partial<Record<ColorPart, PartColor>>;
  onChange: (part: ColorPart, color: PartColor | undefined) => void;
  /** The accent a widget has without choosing one, shown as picked. */
  accentFallback: PartColor | undefined;
  /** A second click takes the accent back too, not only a single part. */
  clearable?: boolean;
  /** Own names for single parts. */
  labels?: Partial<Record<ColorPart, string>>;
  /** More settings of the selected part, under its colours. */
  extra?: (part: ColorPart) => React.ReactNode;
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
  clearable = false,
  labels,
  extra,
}: Props) {
  const t = useTranslations("widgets");
  const [selected, setSelected] = useState<ColorPart>(parts[0]);
  const part = parts.includes(selected) ? selected : parts[0];
  // The accent and the background always have a colour in effect: without
  // one of its own, the background is the accent's. A title, icon or text
  // without one follows the widget's style, which no swatch stands for.
  const color =
    value[part] ??
    (part === "accent"
      ? accentFallback
      : part === "backgroundColor"
        ? (value.accent ?? accentFallback)
        : undefined);

  return (
    <fieldset className={`${styles.field} ${styles.colorParts}`}>
      <legend className={styles.label}>{t("colors")}</legend>
      <SegmentedControl
        variant="surface"
        value={part}
        onChange={(next) => setSelected(next as ColorPart)}
        items={parts.map((id) => ({
          value: id,
          label:
            labels?.[id] ??
            // With a gradient the background is where it starts.
            (id === "backgroundColor" && parts.includes("gradientColor")
              ? t("color_gradientStart")
              : t(`color_${id}`)),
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
        {PART_COLORS.map((accent) => (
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
                (clearable || part !== "accent") && value[part] === accent
                  ? undefined
                  : accent,
              )
            }
          />
        ))}
      </div>
      {!color && <span className={styles.help}>{t("colorFollows")}</span>}
      {extra?.(part)}
    </fieldset>
  );
}
