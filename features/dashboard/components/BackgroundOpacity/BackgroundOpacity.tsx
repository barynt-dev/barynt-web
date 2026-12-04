"use client";

import { useTranslations } from "next-intl";
import {
  BACKGROUND_OPACITY_MIN,
  BACKGROUND_OPACITY_STEP,
  type PartColor,
} from "@/features/dashboard/widgets";
import type { ColorPart } from "../ColorParts/ColorParts";
import styles from "../WidgetSettings/widgetSettings.module.scss";

interface Props {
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
function BackgroundOpacity({ value = 100, onChange }: Props) {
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
