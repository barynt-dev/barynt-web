"use client";

import { useTranslations } from "next-intl";
import type { CSSProperties } from "react";
import { shownElements } from "@/features/dashboard/widgets/widgets";
import { type BodyProps, marked } from "../shared";
import styles from "../widget.module.scss";
import {
  type ChartData,
  Empty,
  useMeasureFormat,
  useSliceName,
} from "./chart-parts";

export function Matrix({
  widget,
  data,
  labels,
  activeElement,
}: BodyProps & { data: Extract<ChartData, { type: "matrix" }> }) {
  const name = useSliceName();
  const t = useTranslations("widgets");
  const fmt = useMeasureFormat(widget.config.measure);
  if (data.rows.length === 0) return <Empty />;
  const elements = shownElements(widget);
  const find = (kind: (typeof elements)[number]["kind"]) =>
    elements.find((e) => e.kind === kind);
  const heatEl = find("heatmap");
  const percent = !!find("rowPercent");
  const rowTotalsEl = find("rowTotals");
  const colTotalsEl = find("colTotals");
  const rowSums = data.cells.map((row) => row.reduce((a, v) => a + v, 0));
  const colSums = data.cols.map((_, j) =>
    data.cells.reduce((a, row) => a + row[j], 0),
  );
  const extraCol = !!rowTotalsEl;
  const rowMax = data.cells.map((row) => Math.max(0, ...row));
  /** How dark a cell is: against the whole matrix, or its own row. */
  const shade = (i: number, j: number) =>
    !heatEl
      ? 0
      : heatEl.style === "row"
        ? rowMax[i]
          ? data.cells[i][j] / rowMax[i]
          : 0
        : data.max
          ? data.cells[i][j] / data.max
          : 0;
  const cell = (v: number, rowSum: number) =>
    !labels.values
      ? ""
      : percent
        ? `${rowSum ? Math.round((v / rowSum) * 100) : 0} %`
        : fmt(v, false);
  return (
    <div
      className={styles.matrix}
      style={{
        gridTemplateColumns: `minmax(3rem, 1.4fr) repeat(${data.cols.length + (extraCol ? 1 : 0)}, minmax(0, 1fr))`,
      }}
    >
      <span className={styles.mHead} />
      {data.cols.map((col) => (
        <span key={col.key} className={styles.mHead} title={name(col)}>
          {labels.axes ? name(col, widget.config.groupBy2) : ""}
        </span>
      ))}
      {rowTotalsEl && (
        <span
          className={styles.mHead}
          {...marked(activeElement, rowTotalsEl.id)}
        >
          {rowTotalsEl.label?.trim() || "Σ"}
        </span>
      )}
      {data.rows.map((row, i) => [
        <span key={`${row.key}-h`} className={styles.mRow} title={name(row)}>
          {labels.axes ? name(row, widget.config.groupBy) : ""}
        </span>,
        ...data.cols.map((col, j) => (
          <span
            key={`${row.key}-${col.key}`}
            style={
              {
                "--v": shade(i, j),
              } as CSSProperties
            }
            title={`${name(row)} × ${name(col)}: ${data.cells[i][j]}`}
          >
            {cell(data.cells[i][j], rowSums[i])}
          </span>
        )),
        ...(extraCol
          ? [
              <span key={`${row.key}-sum`} className={styles.mSum}>
                {fmt(rowSums[i], false)}
              </span>,
            ]
          : []),
      ])}
      {colTotalsEl && [
        <span
          key="sum-h"
          className={styles.mRow}
          {...marked(activeElement, colTotalsEl.id)}
        >
          {colTotalsEl.label?.trim() || t("total")}
        </span>,
        ...colSums.map((sum, j) => (
          <span key={`sum-${data.cols[j].key}`} className={styles.mSum}>
            {fmt(sum, false)}
          </span>
        )),
        ...(extraCol
          ? [
              <span key="sum-all" className={styles.mSum}>
                {fmt(
                  rowSums.reduce((a, v) => a + v, 0),
                  false,
                )}
              </span>,
            ]
          : []),
      ]}
    </div>
  );
}
