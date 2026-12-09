"use client";

import { useTranslations } from "next-intl";
import { Switch } from "@/components/ui/atoms/Switch/Switch";
import {
  ISSUE_WIDGET_BACKGROUNDS,
  type IssueWidgetBackground,
  type IssueWidgetLook,
  issueShownAccent,
} from "@/features/issues/widgets/model/issue-layout";
import type { IssueWidgetConfig } from "@/features/issues/widgets/model/issue-widgets";
import type { PartColor } from "@/features/widgets/appearance";
import {
  BackgroundChoices,
  type ColorPart,
  ColorParts,
  colorPatch,
  PartOpacity,
} from "@/features/widgets/edit/AppearanceControls";
import type { IssueWidgetContentKind } from "./IssueWidgetContent";
import styles from "./issueWidgetSettings.module.scss";

/** The widgets whose bar (or people) take a colour of their own. */
const BARRED = new Set<IssueWidgetContentKind>([
  "progress",
  "countdown",
  "statusTime",
  "people",
]);

interface Props {
  /** The colours as they are now. */
  value: IssueWidgetLook;
  onChange: (patch: Partial<IssueWidgetLook>) => void;
  /** The background in effect — a default that isn't stored, too. `null`
   *  for a widget that never has one, such as a divider. */
  background: IssueWidgetBackground | null;
  onBackground: (background: IssueWidgetBackground) => void;
  /** The parts besides the accent and the background. */
  parts: readonly ColorPart[];
  labels?: Partial<Record<ColorPart, string>>;
  /** The colour a card draws in without a chosen accent. */
  card?: PartColor;
  /** No colour until one is chosen (a divider): a second click takes it
   *  back. */
  plain?: boolean;
  /** A widget with a bar: its colour, and whether it follows the status. */
  bar?: {
    kind: IssueWidgetContentKind;
    config: IssueWidgetConfig;
    onChange: (patch: IssueWidgetConfig) => void;
  };
}

/**
 * A widget's background and colours: the background as small previews, then
 * one palette for the accent and each part — with the background's strength
 * and the bar's colour where there are such. The add panel and the settings
 * window share it.
 */
export function IssueLookSettings({
  value,
  onChange,
  background,
  onBackground,
  parts,
  labels,
  card,
  plain = false,
  bar,
}: Props) {
  const t = useTranslations("issueLayout");
  const tw = useTranslations("widgets");
  const tc = useTranslations("issueWidgets");
  const barred = bar && BARRED.has(bar.kind) ? bar : undefined;
  const shown = background ?? "none";

  return (
    <>
      {background && (
        <fieldset className={styles.group}>
          <legend className={styles.label}>{t("background")}</legend>
          <BackgroundChoices
            options={ISSUE_WIDGET_BACKGROUNDS}
            value={shown}
            look={value}
            label={(bg) => t(`bg_${bg}`)}
            accent={(bg) => value.accent ?? issueShownAccent(bg, card)}
            onChange={onBackground}
          />
        </fieldset>
      )}

      <ColorParts
        // The accent first: it colours everything, the rest refines it. A
        // background of its own only where the widget has one.
        parts={[
          "accent",
          ...(shown !== "none" ? (["backgroundColor"] as const) : []),
          ...(shown === "gradient" ? (["gradientColor"] as const) : []),
          ...parts,
          ...(barred ? (["barColor"] as const) : []),
        ]}
        labels={{
          ...labels,
          // The people's colour marks the assignee, not a bar.
          ...(barred && {
            barColor:
              barred.kind === "people"
                ? tc("color_people")
                : tw("color_barColor"),
          }),
        }}
        value={{ ...value, barColor: barred?.config.barColor }}
        accentFallback={plain ? undefined : issueShownAccent(shown, card)}
        clearable={plain}
        onChange={(part, color) => {
          if (part === "barColor") return barred?.onChange({ barColor: color });
          onChange(colorPatch(part, color));
          // A new accent takes the bar's own colour back with the rest.
          if (part === "accent" && barred?.config.barColor)
            barred.onChange({ barColor: undefined });
        }}
        extra={(part) =>
          part === "barColor" ? (
            barred &&
            barred.kind !== "people" && (
              <Switch
                checked={!!barred.config.barStatus}
                onChange={(on) =>
                  barred.onChange({ barStatus: on || undefined })
                }
                label={tc(
                  barred.kind === "countdown"
                    ? "barLight"
                    : barred.kind === "statusTime"
                      ? "barStatusTime"
                      : "barStatus",
                )}
              />
            )
          ) : (
            <PartOpacity part={part} value={value} onChange={onChange} />
          )
        }
      />
    </>
  );
}
