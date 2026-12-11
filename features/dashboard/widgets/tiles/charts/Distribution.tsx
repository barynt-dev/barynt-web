"use client";

import { useTranslations } from "next-intl";
import type { Slice } from "@/features/dashboard/widgets/types";
import { shownElement } from "@/features/dashboard/widgets/widgets";
import { Link, useRouter } from "@/i18n/navigation";
import { useWidgetFieldNames } from "../fieldNames";
import { type BodyProps, marked } from "../shared";
import styles from "../widget.module.scss";
import {
  type ChartData,
  Empty,
  useMeasureFormat,
  useSliceName,
} from "./chart-parts";

export function Distribution({
  widget,
  data,
  labels,
  activeElement,
}: BodyProps & { data: Extract<ChartData, { type: "distribution" }> }) {
  const name = useSliceName();
  const router = useRouter();
  const t = useTranslations("widgets");
  const names = useWidgetFieldNames();
  const fmt = useMeasureFormat(widget.config.measure);
  const field = widget.config.groupBy;
  if (data.total === 0) return <Empty />;
  const pct = (n: number) => `${Math.round((n / data.total) * 100)} %`;
  // "Top N": the biggest N, the rest folded into "Weitere" — or left out.
  const topEl = shownElement(widget, "topN");
  const topN = topEl?.value;
  const slices: Slice[] =
    topN && data.slices.length > topN
      ? [
          ...data.slices.slice(0, topN),
          ...(topEl?.flag
            ? []
            : [
                {
                  key: "_other",
                  label: "",
                  color: "var(--outline)",
                  count: data.slices
                    .slice(topN)
                    .reduce((sum, slice) => sum + slice.count, 0),
                },
              ]),
        ]
      : data.slices;
  const totalEl = shownElement(widget, "total");
  const totalName = totalEl?.label?.trim() || t("total");
  const percentEl = shownElement(widget, "percent");
  /** The number beside a slice: its value, its share, or both. */
  const shown = (count: number) =>
    percentEl && percentEl.style !== "only" && labels.values
      ? `${fmt(count, false)} · ${pct(count)}`
      : percentEl
        ? pct(count)
        : fmt(count, false);
  const showValue = labels.values || !!percentEl;

  if (widget.config.chart === "table") {
    return (
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>{names.group(field ?? "status")}</th>
              <th>{names.measure(widget.config.measure ?? "count")}</th>
              <th>{t("share")}</th>
            </tr>
          </thead>
          <tbody>
            {slices.map((slice) => (
              <tr key={slice.key}>
                <td>
                  <i style={{ background: slice.color }} />
                  {slice.href ? (
                    <Link href={slice.href}>{name(slice, field)}</Link>
                  ) : (
                    name(slice, field)
                  )}
                </td>
                <td>{fmt(slice.count, false)}</td>
                <td>{pct(slice.count)}</td>
              </tr>
            ))}
          </tbody>
          {totalEl && (
            <tfoot {...marked(activeElement, totalEl.id)}>
              <tr>
                <td>{totalName}</td>
                <td>{fmt(data.total, false)}</td>
                <td>100 %</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    );
  }

  if (widget.config.chart === "bars") {
    const max = Math.max(1, ...slices.map((s) => s.count));
    return (
      <div className={styles.bars}>
        {totalEl && (
          <div
            className={`${styles.sumRow} ${styles.noS}`}
            {...marked(activeElement, totalEl.id)}
          >
            {totalName} <b>{fmt(data.total)}</b>
          </div>
        )}
        {slices.map((slice) => {
          const inner = (
            <>
              {labels.axes && (
                <span className={styles.name}>{name(slice, field)}</span>
              )}
              <span className={styles.track}>
                <i
                  style={{
                    width: `${(slice.count / max) * 100}%`,
                    background: slice.color,
                  }}
                />
              </span>
              {showValue && <span>{shown(slice.count)}</span>}
            </>
          );
          return slice.href ? (
            <Link
              key={slice.key}
              href={slice.href}
              className={`${styles.bar} ${styles.sliceLink}`}
              title={`${name(slice, field)}: ${slice.count}`}
            >
              {inner}
            </Link>
          ) : (
            <div key={slice.key} className={styles.bar}>
              {inner}
            </div>
          );
        })}
      </div>
    );
  }

  // The ring: one circle per slice, offset by everything before it.
  const circumference = 100;
  let offset = 0;
  return (
    <div className={styles.ringRow}>
      <svg viewBox="0 0 42 42" role="img" aria-label={String(data.total)}>
        <g transform="rotate(-90 21 21)" fill="none" strokeWidth={6}>
          <circle cx={21} cy={21} r={15.915} stroke="var(--track)" />
          {slices.map((slice) => {
            const part = (slice.count / data.total) * circumference;
            const el = (
              // biome-ignore lint/a11y/noStaticElementInteractions: a pointer shortcut — the legend beside it holds the same links for keyboard and screen readers
              <circle
                key={slice.key}
                cx={21}
                cy={21}
                r={15.915}
                stroke={slice.color}
                strokeDasharray={`${part} ${circumference - part}`}
                strokeDashoffset={-offset}
                className={slice.href ? styles.segment : undefined}
                onClick={
                  slice.href ? () => router.push(slice.href ?? "") : undefined
                }
              >
                <title>{`${name(slice, field)}: ${slice.count}`}</title>
              </circle>
            );
            offset += part;
            return el;
          })}
        </g>
        {totalEl && (
          <text
            x={21}
            y={23.6}
            textAnchor="middle"
            fill="currentColor"
            fontSize={8}
            fontWeight={750}
          >
            {fmt(data.total, false)}
          </text>
        )}
      </svg>
      {labels.legend && (
        <div className={`${styles.list} ${styles.noS}`}>
          {slices.map((slice) => {
            const inner = (
              <>
                <i style={{ background: slice.color }} />
                <span className={styles.name}>{name(slice, field)}</span>
                {showValue ? <span>{shown(slice.count)}</span> : <span />}
              </>
            );
            return slice.href ? (
              <Link
                key={slice.key}
                href={slice.href}
                className={`${styles.listRow} ${styles.sliceLink}`}
              >
                {inner}
              </Link>
            ) : (
              <div key={slice.key} className={styles.listRow}>
                {inner}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
