"use client";

import { useFormatter, useTranslations } from "next-intl";
import { type BodyProps, TimeAxis } from "../shared";
import styles from "../widget.module.scss";
import { type ChartData, Empty } from "./chart-parts";

/** Cumulative flow (BARY-171): how many issues sat in each category (or
 *  status) at the end of every bucket, stacked — done at the bottom. */
export function CumulativeFlow({
  data,
  labels,
  bucketLabel,
}: BodyProps & { data: Extract<ChartData, { type: "cfd" }> }) {
  const t = useTranslations("widgets");
  const n = data.dates.length;
  const nameOf = (band: (typeof data.bands)[number]) =>
    band.label || t(`category_${band.key as "backlog"}`);
  const sums = data.dates.map((_, i) =>
    data.bands.reduce((a, b) => a + b.values[i], 0),
  );
  const max = Math.max(1, ...sums);
  if (sums.every((v) => v === 0)) return <Empty />;
  const x = (i: number) => (n === 1 ? 50 : (i / (n - 1)) * 100);
  const y = (v: number) => 100 - (v / max) * 96;
  // Each band runs along its own top, then back along the one beneath.
  const below = data.dates.map(() => 0);
  const paths = data.bands.map((band) => {
    const bottom = [...below];
    const top = band.values.map((v, i) => {
      below[i] += v;
      return below[i];
    });
    const up = top.map((v, i) => `${i ? "L" : "M"}${x(i)} ${y(v)}`).join(" ");
    const down = bottom
      .map((v, i) => [x(i), y(v)] as const)
      .reverse()
      .map(([px, py]) => `L${px} ${py}`)
      .join(" ");
    return { band, d: `${up} ${down}Z` };
  });
  const last = n - 1;

  return (
    <>
      {labels.legend && (
        <div className={`${styles.legend} ${styles.noShort}`}>
          {[...data.bands].reverse().map((band) => (
            <span key={band.key}>
              <i style={{ background: band.color }} />
              {nameOf(band)} <b>{band.values[last]}</b>
            </span>
          ))}
        </div>
      )}
      <svg
        className={styles.chart}
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        role="img"
        aria-label={data.bands
          .map((b) => `${nameOf(b)} ${b.values[last]}`)
          .join(", ")}
      >
        {paths.map(({ band, d }) => (
          <path key={band.key} d={d} fill={band.color} opacity={0.88}>
            <title>{`${nameOf(band)}: ${band.values[last]}`}</title>
          </path>
        ))}
      </svg>
      {labels.axes && <TimeAxis keys={data.dates} label={bucketLabel} />}
    </>
  );
}

/** Time in status (BARY-171): the average stay per status (or category),
 *  for stays that ended in the range. */
export function TimeInStatus({
  data,
  labels,
}: BodyProps & { data: Extract<ChartData, { type: "timeInStatus" }> }) {
  const t = useTranslations("widgets");
  const format = useFormatter();
  if (data.rows.length === 0) return <Empty />;
  const max = Math.max(1, ...data.rows.map((r) => r.days));
  const nameOf = (row: (typeof data.rows)[number]) =>
    row.label || t(`category_${row.key as "backlog"}`);
  return (
    <div className={styles.bars}>
      {data.rows.map((row) => (
        <div
          key={row.key}
          className={styles.bar}
          title={`${nameOf(row)}: ${t("days", { days: format.number(row.days) })} · ${t("stays", { count: row.count })}`}
        >
          {labels.axes && <span className={styles.name}>{nameOf(row)}</span>}
          <span className={styles.track}>
            <i
              style={{
                width: `${(row.days / max) * 100}%`,
                background: row.color,
              }}
            />
          </span>
          {labels.values && (
            <span>
              {t("days", {
                days: format.number(row.days, { maximumFractionDigits: 1 }),
              })}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
