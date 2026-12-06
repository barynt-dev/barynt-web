import type { CSSProperties } from "react";
import { z } from "zod";

export const PAINTED_BACKGROUNDS = ["tint", "gradient", "fill"] as const;

/** Accent colors — the app's chart and named colors, plus pink and gray. */
export const ACCENTS = [
  "blue",
  "teal",
  "green",
  "lime",
  "ochre",
  "amber",
  "orange",
  "red",
  "pink",
  "purple",
  "indigo",
  "gray",
] as const;
export type WidgetAccent = (typeof ACCENTS)[number];

/** What a widget and its parts can be painted in: the accents, plus the
 *  neutral text colour ("on surface") — not for data such as a chart's
 *  series. */
export const PART_COLORS = [...ACCENTS, "onSurface"] as const;
export type PartColor = (typeof PART_COLORS)[number];

/** The background's strength in percent. Below this one a background stays
 *  visible; at 100 it is as the style draws it, and nothing is stored. */
export const BACKGROUND_OPACITY_MIN = 20;
export const BACKGROUND_OPACITY_STEP = 10;
export const backgroundOpacitySchema = z
  .number()
  .int()
  .min(BACKGROUND_OPACITY_MIN)
  .max(100);

/** What a widget's element carries for its background beyond the style: its
 *  colours and strength. A full colour this faint no longer takes dark ink. */
export function backgroundProps(
  look:
    | {
        backgroundColor?: PartColor;
        gradientColor?: PartColor;
        backgroundOpacity?: number;
        /** The strength of the gradient's second colour, in percent. */
        gradientOpacity?: number;
      }
    | undefined,
  background: string | undefined,
) {
  const opacity = look?.backgroundOpacity ?? 100;
  const end = look?.gradientOpacity ?? 100;
  return {
    "data-bg-color": look?.backgroundColor,
    "data-gradient-color": look?.gradientColor,
    "data-bg-faint": (background === "fill" && opacity <= 50) || undefined,
    style:
      opacity < 100 || end < 100
        ? ({
            "--bg-alpha": opacity / 100,
            "--end-alpha": end / 100,
          } as CSSProperties)
        : undefined,
  };
}
