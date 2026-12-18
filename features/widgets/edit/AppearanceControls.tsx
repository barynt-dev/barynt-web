"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { SegmentContent } from "@/components/ui/atoms/SegmentedControl/SegmentContent";
import { SegmentedControl } from "@/components/ui/atoms/SegmentedControl/SegmentedControl";
import {
  BACKGROUND_OPACITY_MIN,
  BACKGROUND_OPACITY_STEP,
  PART_COLORS,
  type PartColor,
} from "../appearance";
import appearanceStyles from "../appearance.module.scss";
import styles from "./appearance.module.scss";

const COLOR_PARTS = [
  "accent",
  "backgroundColor",
  "gradientColor",
  "titleColor",
  "iconColor",
  "textColor",
] as const;

export type ColorPart = (typeof COLOR_PARTS)[number];

function isColorPart(value: string): value is ColorPart {
  return COLOR_PARTS.some((part) => part === value);
}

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

interface Props<Part extends string> {
  /** The parts that take a colour, in the order shown. */
  parts: readonly Part[];
  value: Partial<Record<Part, PartColor>>;
  onChange: (part: Part, color: PartColor | undefined) => void;
  /** The accent a widget has without choosing one, shown as picked. */
  accentFallback: PartColor | undefined;
  /** A second click takes the accent back too, not only a single part. */
  clearable?: boolean;
  /** Own names for single parts. */
  labels?: Partial<Record<Part, string>>;
  /** More settings of the selected part, under its colours. */
  extra?: (part: Part) => React.ReactNode;
}

/**
 * One palette for all of a widget's colours: the buttons above it say which
 * part it paints. Shared by the dashboard's widgets and an issue's.
 */
export function ColorParts<Part extends string>({
  parts,
  value,
  onChange,
  accentFallback,
  clearable = false,
  labels,
  extra,
}: Props<Part>) {
  const t = useTranslations("widgets");
  const [selected, setSelected] = useState<Part>(parts[0]);
  const part = parts.includes(selected) ? selected : parts[0];
  // The accent and the background always have a colour in effect: without
  // one of its own, the background is the accent's. A title, icon or text
  // without one follows the widget's style, which no swatch stands for.
  const partLabel = (id: string) => (isColorPart(id) ? t(`color_${id}`) : id);
  const valueByPart: Partial<Record<string, PartColor>> = value;
  const color =
    value[part] ??
    (part === "accent"
      ? accentFallback
      : part === "backgroundColor"
        ? (valueByPart.accent ?? accentFallback)
        : undefined);

  return (
    <fieldset className={styles.field}>
      <legend className={styles.label}>{t("colors")}</legend>
      <SegmentedControl
        fill
        value={part}
        onChange={(next) => {
          const selectedPart = parts.find((part) => part === next);
          if (selectedPart !== undefined) setSelected(selectedPart);
        }}
        items={parts.map((id) => ({
          value: id,
          label:
            labels?.[id] ??
            // With a gradient the background is where it starts.
            (id === "backgroundColor" &&
            parts.some((part) => part === "gradientColor")
              ? t("color_gradientStart")
              : partLabel(id)),
          // A part that has a colour of its own shows it as a dot.
          icon: value[id] && (
            <span
              className={`${styles.partDot} ${appearanceStyles.accent}`}
              data-accent={value[id]}
              aria-hidden="true"
            />
          ),
        }))}
      />
      <SegmentContent>
        <div className={styles.swatches}>
          {PART_COLORS.map((accent) => (
            <button
              key={accent}
              type="button"
              className={`${styles.swatch} ${appearanceStyles.accent}`}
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
      </SegmentContent>
    </fieldset>
  );
}

interface BackgroundChoicesProps<T extends string> {
  options: readonly T[];
  value: T;
  look: { backgroundColor?: PartColor; gradientColor?: PartColor };
  label: (option: T) => string;
  accent: (option: T) => PartColor | undefined;
  disabled?: (option: T) => string | undefined;
  onChange: (option: T) => void;
}

export function BackgroundChoices<T extends string>({
  options,
  value,
  look,
  label,
  accent,
  disabled,
  onChange,
}: BackgroundChoicesProps<T>) {
  return (
    <div className={styles.backgrounds}>
      {options.map((option) => {
        const reason = disabled?.(option);
        return (
          <button
            key={option}
            type="button"
            className={`${styles.bgChoice} ${appearanceStyles.accent}`}
            data-bg={option}
            data-accent={accent(option)}
            data-bg-color={look.backgroundColor}
            data-gradient-color={look.gradientColor}
            aria-pressed={value === option}
            disabled={!!reason}
            title={reason}
            onClick={() => onChange(option)}
          >
            {label(option)}
          </button>
        );
      })}
    </div>
  );
}

interface OpacityProps {
  value: number | undefined;
  /** `undefined` at full strength: that isn't stored. */
  onChange: (opacity: number | undefined) => void;
}

interface PartProps {
  part: ColorPart;
  value: {
    backgroundOpacity?: number;
    gradientColor?: PartColor;
    gradientOpacity?: number;
  };
  onChange: (
    patch: { backgroundOpacity?: number } | { gradientOpacity?: number },
  ) => void;
}

/** The opacity under a background's colours: the background's own, or — for
 *  a gradient — its start's and its end's. Nothing under other parts. */
export function PartOpacity({ part, value, onChange }: PartProps) {
  if (part === "backgroundColor")
    return (
      <BackgroundOpacity
        value={value.backgroundOpacity}
        onChange={(backgroundOpacity) => onChange({ backgroundOpacity })}
      />
    );
  // Without a second colour a gradient ends in the plain surface: there is
  // nothing to make fainter.
  if (part === "gradientColor" && value.gradientColor)
    return (
      <BackgroundOpacity
        value={value.gradientOpacity}
        onChange={(gradientOpacity) => onChange({ gradientOpacity })}
      />
    );
  return null;
}

/** One strength, in percent — the dashboard's widgets and an issue's. */
function BackgroundOpacity({ value = 100, onChange }: OpacityProps) {
  const t = useTranslations("widgets");
  return (
    <label className={styles.opacity}>
      <span className={styles.label}>{t("opacity")}</span>
      <input
        type="range"
        min={BACKGROUND_OPACITY_MIN}
        max={100}
        step={BACKGROUND_OPACITY_STEP}
        value={value}
        onChange={(event) => {
          const next = Number(event.target.value);
          onChange(next < 100 ? next : undefined);
        }}
      />
      <output>{value} %</output>
    </label>
  );
}

/** "More options": what a widget rarely needs, folded away under what it
 *  does need — the add panel and the settings window alike. */
export function WidgetMoreOptions({ children }: { children: React.ReactNode }) {
  const t = useTranslations("widgets");
  return (
    <details className={styles.more}>
      <summary className={styles.summary}>
        <Icon
          icon="lucide:chevron-right"
          width={15}
          className={styles.chevron}
          aria-hidden="true"
        />
        {t("moreOptions")}
      </summary>
      <div className={styles.moreBody}>{children}</div>
    </details>
  );
}
