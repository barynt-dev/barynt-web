"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { SegmentContent } from "@/components/ui/atoms/SegmentedControl/SegmentContent";
import { SegmentedControl } from "@/components/ui/atoms/SegmentedControl/SegmentedControl";
import { ISSUE_GROUP_ICONS } from "@/features/issues/widgets/model/field-icons";
import {
  ISSUE_PROPERTY_GROUP_COLUMNS,
  ISSUE_PROPERTY_GROUP_DENSITIES,
  ISSUE_TAB_STYLES,
  type IssuePropertyGroupLayout,
  type IssuePropertyGroupOrientation,
  type IssueTabGroupLook,
} from "@/features/issues/widgets/model/issue-layout";
import type { IssueContentPart } from "./IssueWidgetContent";
import styles from "./issueWidgetSettings.module.scss";

/** A labelled row of choices. */
function Choice({
  label,
  value,
  options,
  onPick,
}: {
  label: string;
  value: string;
  options: [string, string][];
  onPick: (value: string) => void;
}) {
  return (
    <fieldset className={styles.group}>
      <legend className={styles.label}>{label}</legend>
      <SegmentedControl
        fill
        value={value}
        onChange={onPick}
        items={options.map(([value, label]) => ({ value, label }))}
      />
    </fieldset>
  );
}

export type GroupLookValue = IssuePropertyGroupLayout & {
  orientation: IssuePropertyGroupOrientation;
};

/**
 * A property group's own settings, in parts: its view; how its properties
 * line up; and what is rarely needed — columns or spacing, its icon, names,
 * dividers, folding and pinning.
 */
export function IssueGroupLook({
  value,
  set,
  part,
  title,
}: {
  value: GroupLookValue;
  set: (patch: Partial<GroupLookValue>) => void;
  part: IssueContentPart;
  title?: string;
}) {
  const t = useTranslations("issueLayout");

  if (part === "view")
    return (
      <Choice
        label={t("groupView")}
        value={value.view ?? "standard"}
        options={[
          ["standard", t("groupViewStandard")],
          ["card", t("groupViewCard")],
        ]}
        onPick={(next) => set({ view: next === "card" ? "card" : undefined })}
      />
    );

  if (part === "main")
    return (
      <Choice
        label={t("orientation")}
        value={value.orientation}
        options={[
          ["horizontal", t("orientationHorizontal")],
          ["vertical", t("orientationVertical")],
        ]}
        onPick={(orientation) =>
          set({ orientation: orientation as IssuePropertyGroupOrientation })
        }
      />
    );

  return (
    <>
      {/* Rows one under the other: how much room each takes. */}
      <SegmentContent>
        {value.orientation === "vertical" ? (
          <Choice
            label={t("density")}
            value={value.density ?? "normal"}
            options={ISSUE_PROPERTY_GROUP_DENSITIES.map(
              (d): [string, string] => [d, t(`density_${d}`)],
            )}
            onPick={(next) =>
              set({
                density:
                  next === "compact" || next === "spacious" ? next : undefined,
              })
            }
          />
        ) : (
          <Choice
            label={t("columns")}
            value={String(value.columns ?? "auto")}
            options={[
              ["auto", t("columnsAuto")],
              ...ISSUE_PROPERTY_GROUP_COLUMNS.map((n): [string, string] => [
                String(n),
                String(n),
              ]),
            ]}
            onPick={(next) =>
              set({
                columns: ISSUE_PROPERTY_GROUP_COLUMNS.find(
                  (n) => String(n) === next,
                ),
              })
            }
          />
        )}
      </SegmentContent>
      <fieldset className={styles.group}>
        <legend className={styles.label}>{t("groupIcon")}</legend>
        <div className={styles.icons}>
          <button
            type="button"
            className={styles.iconChoice}
            aria-pressed={!value.icon}
            aria-label={t("iconNone")}
            title={t("iconNone")}
            onClick={() => set({ icon: undefined })}
          >
            <Icon icon="lucide:ban" width={16} />
          </button>
          {ISSUE_GROUP_ICONS.map((icon) => (
            <button
              key={icon}
              type="button"
              className={styles.iconChoice}
              aria-pressed={value.icon === icon}
              aria-label={t("pickIcon", { icon: icon.replace("lucide:", "") })}
              onClick={() => set({ icon })}
            >
              <Icon icon={icon} width={16} />
            </button>
          ))}
        </div>
      </fieldset>
      <Choice
        label={t("labelsSetting")}
        value={value.labels ?? "shown"}
        options={[
          ["shown", t("labelsShown")],
          ["hidden", t("labelsHidden")],
        ]}
        onPick={(next) =>
          set({ labels: next === "hidden" ? "hidden" : undefined })
        }
      />
      {/* A card's tiles are apart already: it draws no dividers. */}
      <SegmentContent>
        {value.view !== "card" && (
          <Choice
            label={t("dividers")}
            value={value.dividers ? "on" : "off"}
            options={[
              ["off", t("off")],
              ["on", t("on")],
            ]}
            onPick={(next) =>
              set({ dividers: next === "on" ? true : undefined })
            }
          />
        )}
      </SegmentContent>
      {title?.trim() && (
        <>
          <Choice
            label={t("groupFold")}
            value={value.fold ?? "open"}
            options={[
              ["open", t("groupFold_open")],
              ["closed", t("groupFold_closed")],
            ]}
            onPick={(next) =>
              set({ fold: next === "closed" ? "closed" : undefined })
            }
          />
          <SegmentContent>
            {value.view !== "card" && (
              <Choice
                label={t("groupTitleDivider")}
                value={value.titleDivider ? "on" : "off"}
                options={[
                  ["off", t("off")],
                  ["on", t("on")],
                ]}
                onPick={(next) =>
                  set({ titleDivider: next === "on" ? true : undefined })
                }
              />
            )}
          </SegmentContent>
        </>
      )}
      <Choice
        label={t("phonePin")}
        value={value.pin ? "on" : "off"}
        options={[
          ["off", t("phonePin_off")],
          ["on", t("phonePin_on")],
        ]}
        onPick={(next) => set({ pin: next === "on" ? true : undefined })}
      />
    </>
  );
}

export type TabLookValue = Pick<IssueTabGroupLook, "style" | "stretch"> & {
  icons: "shown" | "hidden";
};

/** A tab group's bar: its style, and — rarely needed — its width and the
 *  icons in front of the names. */
export function IssueTabLook({
  value,
  set,
  part,
}: {
  value: TabLookValue;
  set: (patch: Partial<TabLookValue>) => void;
  part: Exclude<IssueContentPart, "view">;
}) {
  const t = useTranslations("issueLayout");
  if (part === "main")
    return (
      <Choice
        label={t("tabStyle")}
        value={value.style ?? "underline"}
        options={ISSUE_TAB_STYLES.map((style) => [
          style,
          t(`tabStyle_${style}`),
        ])}
        onPick={(next) =>
          set({
            style: next === "pills" || next === "segmented" ? next : undefined,
          })
        }
      />
    );
  return (
    <>
      <Choice
        label={t("tabWidth")}
        value={value.stretch ? "stretch" : "fit"}
        options={[
          ["fit", t("tabWidthFit")],
          ["stretch", t("tabWidthStretch")],
        ]}
        onPick={(next) =>
          set({ stretch: next === "stretch" ? true : undefined })
        }
      />
      <Choice
        label={t("tabIcons")}
        value={value.icons}
        options={[
          ["hidden", t("off")],
          ["shown", t("on")],
        ]}
        onPick={(next) => set({ icons: next === "shown" ? "shown" : "hidden" })}
      />
    </>
  );
}
