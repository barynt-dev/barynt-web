"use client";

import { useFormatter, useTranslations } from "next-intl";
import { type BodyProps, TimeAxis } from "../shared";
import styles from "../widget.module.scss";
import { type ChartData, Empty } from "./chart-parts";

export function Burnup(
  props: BodyProps & { data: Extract<ChartData, { type: "burnup" }> },
) {
  return props.widget.config.burn === "down" ? (
    <Burndown {...props} />
  ) : (
    <BurnupChart {...props} />
  );
}

/**
 * Burndown (BARY-171): what's still open, against the ideal line from the
 * range's start down to zero on the target day (the range's end without
 * one). Red ticks at the bottom: when new work came in.
 */
function Burndown({
  widget,
  data,
  labels,
  bucketLabel,
}: BodyProps & { data: Extract<ChartData, { type: "burnup" }> }) {
  const t = useTranslations("widgets");
  const format = useFormatter();
  const n = data.points.length;
  if (n === 0) return <Empty />;
  const left = data.points.map((p) => p.total - p.done);
  const added = data.points.map((p) => p.added ?? 0);
  const max = Math.max(1, ...left);
  const x = (i: number) => (n === 1 ? 50 : (i / (n - 1)) * 100);
  const y = (v: number) => 100 - (v / max) * 92;
  // The ideal: from the first bucket's open count to zero on the target —
  // which may lie past the chart's right edge (the line then leaves it).
  const start = localDay(data.points[0].date).getTime();
  const lastStart = localDay(data.points[n - 1].date).getTime();
  const target = widget.config.targetDate
    ? localDay(widget.config.targetDate).getTime()
    : lastStart;
  const span = Math.max(1, lastStart - start);
  const targetX = ((target - start) / span) * 100;
  const idealEndY = targetX > 100 ? y(left[0] * (1 - 100 / targetX)) : y(0);
  const line = left.map((v, i) => `${i ? "L" : "M"}${x(i)} ${y(v)}`).join(" ");
  const maxAdded = Math.max(1, ...added);
  const totalAdded = added.reduce((a, v) => a + v, 0);
  const targetLabel = format.dateTime(new Date(target), {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

  return (
    <>
      {labels.legend && (
        <div className={`${styles.legend} ${styles.noShort}`}>
          <span>
            <i style={{ background: "var(--accent)" }} />
            {t("openPart")} {labels.values && <b>{left[n - 1]}</b>}
          </span>
          <span>– – {t("idealUntil", { date: targetLabel })}</span>
          {totalAdded > 0 && (
            <span>
              <i style={{ background: "var(--red)" }} />
              {t("addedWork")} {labels.values && <b>+{totalAdded}</b>}
            </span>
          )}
        </div>
      )}
      <svg
        className={styles.chart}
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        role="img"
        aria-label={`${t("openPart")} ${left[n - 1]}`}
      >
        <line
          x1={0}
          y1={y(left[0])}
          x2={Math.min(100, targetX)}
          y2={idealEndY}
          stroke="var(--muted)"
          strokeWidth={1.5}
          strokeDasharray="5 4"
          vectorEffect="non-scaling-stroke"
        />
        {added.map((v, i) =>
          v > 0 ? (
            <rect
              // biome-ignore lint/suspicious/noArrayIndexKey: one tick per bucket
              key={i}
              x={x(i) - 0.8}
              width={1.6}
              y={100 - (v / maxAdded) * 14}
              height={(v / maxAdded) * 14}
              fill="var(--red)"
            >
              <title>{`${bucketLabel(data.points[i].date)} · +${v}`}</title>
            </rect>
          ) : null,
        )}
        <path
          d={line}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={2.5}
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {labels.axes && (
        <TimeAxis keys={data.points.map((p) => p.date)} label={bucketLabel} />
      )}
    </>
  );
}

/** `YYYY-MM-DD` at UTC noon — server and browser read the same day. */
function localDay(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12));
}

function BurnupChart({
  data,
  labels,
  bucketLabel,
}: BodyProps & { data: Extract<ChartData, { type: "burnup" }> }) {
  const t = useTranslations("widgets");
  const n = data.points.length;
  const max = Math.max(1, ...data.points.map((p) => p.total));
  const x = (i: number) => (n === 1 ? 50 : (i / (n - 1)) * 100);
  const y = (v: number) => 100 - (v / max) * 96;
  const line = (pick: (p: (typeof data.points)[number]) => number) =>
    data.points
      .map((p, i) => `${i ? "L" : "M"}${x(i)} ${y(pick(p))}`)
      .join(" ");
  const done = line((p) => p.done);
  const total = line((p) => p.total);
  const back = (path: string) =>
    path
      .split(" L")
      .reverse()
      .map((seg) => seg.replace("M", ""))
      .join(" L");
  const last = data.points[n - 1];

  return (
    <>
      <svg
        className={styles.chart}
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        role="img"
        aria-label={
          last ? `${t("doneSeries")} ${last.done} / ${last.total}` : ""
        }
      >
        <path
          d={`${done} L100 100 L0 100Z`}
          fill="var(--chart-3)"
          opacity={0.85}
        />
        <path
          d={`${total} L${back(done)}Z`}
          fill="var(--chart-1)"
          opacity={0.28}
        />
        <path
          d={total}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.5}
          strokeDasharray="4 4"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {labels.axes && (
        <TimeAxis keys={data.points.map((p) => p.date)} label={bucketLabel} />
      )}
      {labels.legend && (
        <div className={`${styles.legend} ${styles.noShort}`}>
          <span>
            <i style={{ background: "var(--chart-3)" }} />
            {t("doneSeries")} {labels.values && last && <b>{last.done}</b>}
          </span>
          <span>
            <i
              style={{
                background:
                  "color-mix(in srgb, var(--chart-1) 45%, transparent)",
              }}
            />
            {t("openPart")}{" "}
            {labels.values && last && <b>{last.total - last.done}</b>}
          </span>
          <span>– – {t("scope")}</span>
        </div>
      )}
    </>
  );
}
