"use client";

import { useTranslations } from "next-intl";
import type { CSSProperties } from "react";
import { shownElements } from "@/features/dashboard/widgets/widgets";
import { Link } from "@/i18n/navigation";
import { type BodyProps, marked, TimeAxis } from "../shared";
import styles from "../widget.module.scss";
import {
  type ChartData,
  Empty,
  useMeasureFormat,
  useSliceName,
} from "./chart-parts";

export function Flow({
  widget,
  data,
  labels,
  bucketLabel,
  activeElement,
}: BodyProps & { data: Extract<ChartData, { type: "flow" }> }) {
  const t = useTranslations("widgets");
  const fmt = useMeasureFormat(widget.config.measure);
  const sliceName = useSliceName();
  const pair = data.timeBy === "createdClosed";
  const chart =
    widget.config.seriesChart === "stacked" && data.series.length < 2
      ? "bars"
      : (widget.config.seriesChart ?? "bars");
  const nameOf = (s: (typeof data.series)[number]) =>
    s.key === "created"
      ? t("created")
      : s.key === "closed"
        ? t("closed")
        : s.key === "all"
          ? t(`timeBy_${data.timeBy}`)
          : sliceName(
              { key: s.key, label: s.label, color: s.color, count: 0 },
              widget.config.splitBy,
            );
  const elements = shownElements(widget);
  const kinds = new Set(elements.map((e) => e.kind));
  const find = (kind: (typeof elements)[number]["kind"]) =>
    elements.find((e) => e.kind === kind);
  const n = data.dates.length;
  // "Kumulativ": every bucket carries the ones before it.
  const running = (values: number[]) => {
    let sum = 0;
    return values.map((v) => {
      sum += v;
      return sum;
    });
  };
  const shape = (values: number[]) =>
    kinds.has("cumulative") ? running(values) : values;
  const series = data.series.map((s) => ({ ...s, values: shape(s.values) }));
  const previousEl = find("previous");
  const previous = previousEl && data.previous ? shape(data.previous) : null;
  // The range before as pale columns behind the bars (not on a line chart).
  const ghost = previousEl?.style === "bars" && chart !== "line";
  const goalEl = find("goalLine");
  const goal = goalEl?.value ?? null;
  const goalName = goalEl?.label?.trim() || t("goal");
  // Its color comes from CSS (`[data-goal]`), red by default.
  const goalColor = "var(--goal)";
  const averageEl = find("average");
  const sums = data.dates.map((_, i) =>
    series.reduce((a, s) => a + s.values[i], 0),
  );
  // The average per bucket — of the stack's sums, or of the first series.
  const averaged = chart === "stacked" ? sums : (series[0]?.values ?? []);
  const average =
    kinds.has("average") && n ? averaged.reduce((a, v) => a + v, 0) / n : null;
  const max = Math.max(
    1,
    ...(chart === "stacked" ? sums : series.flatMap((s) => s.values)),
    ...(previous ?? []),
    goal ?? 0,
  );
  const showValues = labels.values && chart === "bars" && n <= 14;
  const all = data.series.every((s) => s.total === 0);
  const net = pair ? data.series[0].total - data.series[1].total : 0;
  const total = data.series.reduce((a, s) => a + s.total, 0);
  // Where a value sits, in the overlay's 0–100 box: bars fill the full
  // height and sit in the middle of their column; the line leaves 6 % on top.
  const yOf = (v: number) =>
    chart === "line" ? 100 - (v / max) * 94 : 100 - (v / max) * 100;
  const xOf = (i: number) =>
    chart === "line"
      ? n === 1
        ? 50
        : (i / (n - 1)) * 100
      : ((i + 0.5) / n) * 100;
  const overlay = ((previous && !ghost) ||
    average !== null ||
    goal !== null) && (
    <svg
      className={`${styles.overlay} ${chart === "line" ? "" : styles.overlayCols}`}
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {previous && !ghost && (
        <polyline
          points={previous.map((v, i) => `${xOf(i)},${yOf(v)}`).join(" ")}
          fill="none"
          stroke="var(--muted)"
          strokeWidth={1.5}
          strokeDasharray="4 3"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      )}
      {average !== null && (
        <line
          x1={0}
          x2={100}
          y1={yOf(average)}
          y2={yOf(average)}
          stroke="var(--on-surface)"
          strokeWidth={1}
          strokeDasharray="2 3"
          vectorEffect="non-scaling-stroke"
        />
      )}
      {goal !== null && (
        <line
          x1={0}
          x2={100}
          y1={yOf(goal)}
          y2={yOf(goal)}
          stroke={goalColor}
          strokeWidth={1.5}
          strokeDasharray="5 3"
          vectorEffect="non-scaling-stroke"
        />
      )}
    </svg>
  );

  const legend = (id: string) => (
    <div
      key={id}
      className={`${styles.legend} ${styles.noShort}`}
      {...marked(activeElement, id)}
    >
      {data.series.map((s) => (
        <span key={s.key}>
          <i style={{ background: s.color }} />
          {nameOf(s)} <b>{fmt(s.total)}</b>
        </span>
      ))}
      {pair && (
        <span>
          {t("net")}{" "}
          <b className={net > 0 ? styles.bad : net < 0 ? styles.good : ""}>
            {net > 0 ? `+${fmt(net)}` : fmt(net)}
          </b>
        </span>
      )}
      {previous && <span>– – {t("previousRange")}</span>}
      {average !== null && !kinds.has("sumRow") && (
        <span>
          ⋯ {t("averageShort")} <b>{fmt(Math.round(average * 10) / 10)}</b>
        </span>
      )}
      {goal !== null && (
        <span className={styles.goalKey} data-goal={goalEl?.color}>
          – – {goalName} <b>{fmt(goal)}</b>
        </span>
      )}
    </div>
  );
  const legendEl = find("legend");

  return (
    <>
      {/* Legend and total row above the chart, in their order. */}
      {elements.map((e) =>
        e.kind === "sumRow" ? (
          <div
            key={e.id}
            className={styles.sumRow}
            {...marked(activeElement, e.id)}
          >
            {e.label?.trim() || t("total")} <b>{fmt(total)}</b>
            {average !== null && (
              <span className={styles.noS}>
                {" · "}
                {t("averageShort")} <b>{fmt(Math.round(average * 10) / 10)}</b>
              </span>
            )}
          </div>
        ) : e.kind === "legend" && e.style !== "bottom" ? (
          legend(e.id)
        ) : null,
      )}
      {all ? (
        <Empty />
      ) : (
        <div className={styles.plot} data-goal={goalEl?.color}>
          {chart === "line" ? (
            <svg
              className={styles.chart}
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              role="img"
              aria-label={data.series
                .map((s) => `${nameOf(s)} ${s.total}`)
                .join(", ")}
            >
              {series.map((s) => (
                <polyline
                  key={s.key}
                  points={s.values
                    .map(
                      (v, i) =>
                        `${n === 1 ? 50 : (i / (n - 1)) * 100},${100 - (v / max) * 94}`,
                    )
                    .join(" ")}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
              ))}
            </svg>
          ) : (
            <div className={styles.cols}>
              {data.dates.map((date, i) =>
                chart === "stacked" ? (
                  <div
                    key={date}
                    className={styles.col}
                    title={`${bucketLabel(date)} · ${fmt(sums[i])}`}
                  >
                    {ghost && previous && (
                      <span
                        className={styles.ghost}
                        style={{ height: `${(previous[i] / max) * 100}%` }}
                      />
                    )}
                    <div
                      className={styles.stackCol}
                      style={{ height: `${(sums[i] / max) * 100}%` }}
                    >
                      {series.map((s) =>
                        s.values[i] ? (
                          <Bar
                            key={s.key}
                            value={s.values[i]}
                            max={sums[i] || 1}
                            color={s.color}
                            href={s.hrefs[i]}
                            label={`${bucketLabel(date)} · ${nameOf(s)} ${fmt(s.values[i])}`}
                            showValue={false}
                          />
                        ) : null,
                      )}
                    </div>
                  </div>
                ) : (
                  <div key={date} className={styles.col}>
                    {ghost && previous && (
                      <span
                        className={styles.ghost}
                        style={{ height: `${(previous[i] / max) * 100}%` }}
                      />
                    )}
                    {series.map((s) => (
                      <Bar
                        key={s.key}
                        value={s.values[i]}
                        max={max}
                        color={s.color}
                        href={s.hrefs[i]}
                        label={`${bucketLabel(date)} · ${nameOf(s)} ${fmt(s.values[i])}`}
                        showValue={showValues}
                      />
                    ))}
                  </div>
                ),
              )}
            </div>
          )}
          {overlay}
          {goal !== null && goalEl?.label?.trim() && (
            <span
              className={`${styles.lineLabel} ${chart === "line" ? "" : styles.lineLabelCols}`}
              style={{ "--y": yOf(goal), "--c": goalColor } as CSSProperties}
            >
              {goalName} {fmt(goal)}
            </span>
          )}
          {average !== null && averageEl?.flag && (
            <span
              className={`${styles.lineLabel} ${chart === "line" ? "" : styles.lineLabelCols}`}
              style={
                {
                  "--y": yOf(average),
                  "--c": "var(--on-surface)",
                } as CSSProperties
              }
            >
              {t("averageShort")} {fmt(Math.round(average * 10) / 10)}
            </span>
          )}
        </div>
      )}
      {labels.axes && <TimeAxis keys={data.dates} label={bucketLabel} />}
      {legendEl?.style === "bottom" && legend(legendEl.id)}
    </>
  );
}

/** One column of a bar pair — a link to its issues when it has any. */
function Bar({
  value,
  max,
  color,
  href,
  label,
  showValue,
}: {
  value: number;
  max: number;
  color: string;
  href: string | null | undefined;
  label: string;
  showValue: boolean;
}) {
  const style = { height: `${(value / max) * 100}%`, background: color };
  const number = showValue && value > 0 && (
    <em className={`${styles.value} ${styles.noShort}`}>{value}</em>
  );
  return href ? (
    <Link
      href={href}
      className={styles.barLink}
      style={style}
      title={label}
      aria-label={label}
    >
      {number}
    </Link>
  ) : (
    <i style={style}>{number}</i>
  );
}
