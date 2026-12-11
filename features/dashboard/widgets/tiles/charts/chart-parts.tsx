"use client";

import { useFormatter, useTranslations } from "next-intl";
import type { Slice, WidgetData } from "@/features/dashboard/widgets/types";
import type { Widget } from "@/features/dashboard/widgets/widgets";
import { useWidgetFieldNames } from "../fieldNames";
import styles from "../widget.module.scss";

export type ChartData = Extract<
  WidgetData,
  {
    type:
      | "distribution"
      | "flow"
      | "burnup"
      | "cycle"
      | "age"
      | "matrix"
      | "workload"
      | "cfd"
      | "timeInStatus";
  }
>;

export function Empty() {
  const t = useTranslations("widgets");
  return <div className={styles.empty}>{t("empty")}</div>;
}

/** "_none" / "_other" get their words here, everything else its name. */
export function useSliceName() {
  const t = useTranslations("widgets");
  return (slice: Slice, field?: string) =>
    field === "statusCategory" && !slice.label && slice.key !== "_other"
      ? t(`category_${slice.key as "backlog"}`)
      : slice.key === "_other"
        ? t("other")
        : // A custom yes/no (BARY-197) comes without a name.
          !slice.label && (slice.key === "yes" || slice.key === "no")
          ? t(slice.key === "yes" ? "answerYes" : "answerNo")
          : slice.key === "_none"
            ? field === "label"
              ? t("noneLabel")
              : field === "assignee"
                ? t("noneAssignee")
                : t("noneValue")
            : slice.label;
}

/** A value in the widget's measure — "12", "34 SP", "6,5 h". */
export function useMeasureFormat(measure: Widget["config"]["measure"]) {
  const names = useWidgetFieldNames();
  const format = useFormatter();
  const suffix = names.unit(measure);
  return (n: number, unit = true) => {
    const v = format.number(n, { maximumFractionDigits: 1 });
    return unit && suffix ? `${v} ${suffix}` : v;
  };
}
