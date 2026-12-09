"use client";

import { useFormatter, useTranslations } from "next-intl";
import type { Slice, WidgetData } from "@/features/dashboard/widgets/types";
import type { Widget } from "@/features/dashboard/widgets/widgets";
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
        : slice.key === "_none"
          ? field === "label"
            ? t("noneLabel")
            : t("noneAssignee")
          : slice.label;
}

/** A value in the widget's measure — "12", "34 SP", "6,5 h". */
export function useMeasureFormat(measure: Widget["config"]["measure"]) {
  const t = useTranslations("widgets");
  const format = useFormatter();
  return (n: number, unit = true) => {
    const v = format.number(n, { maximumFractionDigits: 1 });
    return unit && measure && measure !== "count"
      ? `${v} ${t(`unit_${measure}`)}`
      : v;
  };
}
