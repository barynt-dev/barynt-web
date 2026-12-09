"use client";

import { useFormatter, useTranslations } from "next-intl";
import type { CSSProperties } from "react";
import { Link } from "@/i18n/navigation";
import { type BodyProps, Spark } from "../shared";
import styles from "../widget.module.scss";
import { type ChartData, Empty } from "./chart-parts";

export function Cycle({
  widget,
  data,
  labels,
  issueHref,
}: BodyProps & { data: Extract<ChartData, { type: "cycle" }> }) {
  const t = useTranslations("widgets");
  const format = useFormatter();
  const num = (n: number) => format.number(n, { maximumFractionDigits: 1 });
  if (data.points.length === 0) return <Empty />;

  const delta =
    data.avg !== null && data.previous !== null
      ? Math.round((data.avg - data.previous) * 10) / 10
      : null;
  // A round top for the day axis, with room above P95; dots beyond it sit
  // on the top edge.
  const raw = Math.max(1, (data.p95 ?? 1) * 1.2);
  const step =
    raw <= 5 ? 1 : raw <= 15 ? 5 : raw <= 40 ? 10 : raw <= 90 ? 30 : 60;
  const top = Math.ceil(raw / step) * step;
  const y = (days: number) => Math.min(100, (days / top) * 100);
  const times = data.points.map((p) => p.closed);
  const from = Math.min(...times);
  const to = Math.max(...times);
  const span = Math.max(1, to - from);
  const x = (ms: number) => ((ms - from) / span) * 100;
  const tone = (days: number) =>
    data.p95 !== null && days > data.p95
      ? "red"
      : data.p75 !== null && days > data.p75
        ? "amber"
        : undefined;
  const day = (ms: number) =>
    format.dateTime(new Date(ms), {
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    });
  const marks = [
    {
      key: "p50",
      label: t("medianShort"),
      value: data.p50,
      color: "var(--teal)",
    },
    { key: "p75", label: "P75", value: data.p75, color: "var(--amber)" },
    { key: "p95", label: "P95", value: data.p95, color: "var(--red)" },
  ].filter(
    (m): m is { key: string; label: string; value: number; color: string } =>
      m.value !== null,
  );
  const trend = delta !== null && delta !== 0 && (
    <span className={`${styles.trend} ${delta < 0 ? styles.good : styles.bad}`}>
      {delta > 0 ? "▲" : "▼"} {num(Math.abs(delta))}
    </span>
  );

  return (
    <>
      {/* Small and medium: the number and how it moved. */}
      <div className={`${styles.kpi} ${styles.onlyShort}`}>
        <div>
          <div className={styles.big}>
            {data.avg === null ? "–" : num(data.avg)}
            <small>{t("daysUnit")}</small>
          </div>
          <div className={styles.sub}>
            {trend} {data.p50 !== null && t("median", { days: num(data.p50) })}
          </div>
        </div>
        <span className={`${styles.grow} ${styles.noS}`}>
          <Spark values={data.spark} area />
        </span>
      </div>

      {/* Large: the average up top, then every closed issue as a dot over
          time — the band is the usual range (median to P75), red and amber
          dots took longer than 95 % and 75 % of the rest. */}
      <div className={`${styles.cycleLarge} ${styles.noShort}`}>
        <div className={styles.cycleStats}>
          <div>
            <div className={styles.cycleBig}>
              {data.avg === null ? "–" : num(data.avg)}
              <small>{t("daysUnit")}</small>
              {trend}
            </div>
            <div className={styles.sub}>
              {t("cycleSub", { count: data.points.length })}
              {/* Closed without ever being started: no cycle time. */}
              {data.by === "cycle" && !!data.unstarted && (
                <> · {t("cycleUnstarted", { count: data.unstarted })}</>
              )}
            </div>
          </div>
          {labels.legend && (
            <div className={styles.cycleLegend}>
              {marks.map((m) => (
                <span key={m.key} style={{ "--c": m.color } as CSSProperties}>
                  <i />
                  {m.label} <b>{t("days", { days: num(m.value) })}</b>
                </span>
              ))}
            </div>
          )}
        </div>

        {widget.config.cycleView === "histogram" ? (
          <CycleHistogram data={data} labels={labels} />
        ) : (
          <>
            <div className={styles.cyclePlot}>
              {labels.axes && (
                <div className={styles.yAxis}>
                  {[top, top / 2, 0].map((v) => (
                    <span key={v}>{t("days", { days: num(v) })}</span>
                  ))}
                </div>
              )}
              <div className={styles.scatter}>
                <span className={styles.grid} style={{ bottom: "50%" }} />
                {data.p50 !== null && data.p75 !== null && (
                  <span
                    className={styles.band}
                    style={{
                      bottom: `${y(data.p50)}%`,
                      height: `${y(data.p75) - y(data.p50)}%`,
                    }}
                  />
                )}
                {marks.map((m) => (
                  <span
                    key={m.key}
                    className={styles.mark}
                    style={
                      {
                        bottom: `${y(m.value)}%`,
                        "--c": m.color,
                      } as CSSProperties
                    }
                  >
                    {labels.values && !labels.legend && (
                      <em>
                        {m.label} {t("days", { days: num(m.value) })}
                      </em>
                    )}
                  </span>
                ))}
                {/* The dots joined in time order — the trend reads at a glance. */}
                <svg
                  className={styles.scatterLine}
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <polyline
                    points={[...data.points]
                      .sort((a, b) => a.closed - b.closed)
                      .map((p) => `${x(p.closed)},${100 - y(p.days)}`)
                      .join(" ")}
                    fill="none"
                    stroke="var(--accent)"
                    strokeWidth={1.5}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
                {data.points.map((p) => (
                  <Link
                    key={p.id}
                    href={issueHref(p.ref)}
                    className={styles.dotPoint}
                    data-tone={tone(p.days)}
                    style={{ left: `${x(p.closed)}%`, bottom: `${y(p.days)}%` }}
                    title={`${p.ref} · ${p.title} · ${t("days", { days: num(p.days) })} · ${day(p.closed)}`}
                  />
                ))}
              </div>
            </div>
            {labels.axes && (
              <div className={`${styles.axis} ${styles.xAxis}`}>
                <span>{day(from)}</span>
                <span>{day(to)}</span>
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}

/** Upper day bounds of the histogram's bins; the last bin is open. */
const CYCLE_BINS = [1, 2, 3, 5, 7, 14] as const;

/** How many issues took how long (BARY-171) — bins from under a day to
 *  over two weeks, the median as a dashed line. */
function CycleHistogram({
  data,
  labels,
}: {
  data: Extract<ChartData, { type: "cycle" }>;
  labels: BodyProps["labels"];
}) {
  const t = useTranslations("widgets");
  const counts = [...CYCLE_BINS.map(() => 0), 0];
  for (const p of data.points) {
    const i = CYCLE_BINS.findIndex((top) => p.days < top);
    counts[i === -1 ? CYCLE_BINS.length : i] += 1;
  }
  const max = Math.max(1, ...counts);
  const n = counts.length;
  // Where the median falls, across the bins (0–100).
  const median = data.p50;
  const medianAt = (() => {
    if (median === null) return null;
    const i = CYCLE_BINS.findIndex((top) => median < top);
    if (i === -1) return 100 - 50 / n;
    const low = i === 0 ? 0 : CYCLE_BINS[i - 1];
    const share = (median - low) / (CYCLE_BINS[i] - low);
    return ((i + share) / n) * 100;
  })();
  /** Bins past P75 amber, past P95 red — like the dots. */
  const tone = (i: number) => {
    const low = i === 0 ? 0 : CYCLE_BINS[i - 1];
    if (data.p95 !== null && low >= data.p95) return "red";
    if (data.p75 !== null && low >= data.p75) return "amber";
    return undefined;
  };
  const binLabel = (i: number) =>
    i === CYCLE_BINS.length
      ? t("binOver", { days: CYCLE_BINS[i - 1] })
      : i === 0
        ? t("binUnder", { days: CYCLE_BINS[0] })
        : t("binRange", { from: CYCLE_BINS[i - 1], to: CYCLE_BINS[i] });

  return (
    <>
      <div className={styles.histogram}>
        {counts.map((count, i) => (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed bins, in order
            key={i}
            className={styles.col}
            title={`${binLabel(i)}: ${count}`}
          >
            <i
              data-tone={tone(i)}
              style={{ height: `${(count / max) * 100}%` }}
            >
              {labels.values && count > 0 && (
                <em className={styles.value}>{count}</em>
              )}
            </i>
          </div>
        ))}
        {medianAt !== null && (
          <span
            className={styles.medianLine}
            style={{ left: `${medianAt}%` }}
            title={t("median", { days: median ?? 0 })}
          />
        )}
      </div>
      {labels.axes && (
        <div className={`${styles.axis} ${styles.binAxis}`}>
          {counts.map((_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed bins, in order
            <span key={i}>{binLabel(i)}</span>
          ))}
        </div>
      )}
    </>
  );
}
