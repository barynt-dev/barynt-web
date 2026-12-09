"use client";

import { useTranslations } from "next-intl";
import type { BodyProps } from "../shared";
import styles from "../widget.module.scss";
import { type ChartData, Empty } from "./chart-parts";

const AGE_KEYS = ["age_0", "age_1", "age_2", "age_3", "age_4"] as const;

export function Age({
  data,
  labels,
}: BodyProps & { data: Extract<ChartData, { type: "age" }> }) {
  const t = useTranslations("widgets");
  const max = Math.max(1, ...data.buckets);
  if (data.buckets.every((b) => b === 0)) return <Empty />;
  return (
    <>
      <div className={`${styles.cols} ${styles.ageCols}`}>
        {data.buckets.map((count, i) => (
          <div
            key={AGE_KEYS[i]}
            className={styles.col}
            title={`${t(AGE_KEYS[i])}: ${count}`}
          >
            <i style={{ height: `${(count / max) * 100}%` }} data-step={i}>
              {labels.values && count > 0 && (
                <em className={styles.value}>{count}</em>
              )}
            </i>
          </div>
        ))}
      </div>
      {labels.axes && (
        <div className={styles.axis}>
          {AGE_KEYS.map((key) => (
            <span key={key}>{t(key)}</span>
          ))}
        </div>
      )}
    </>
  );
}
