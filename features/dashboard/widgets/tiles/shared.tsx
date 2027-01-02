"use client";

import { Icon } from "@iconify/react";
import type { ChartLabels, Widget } from "@/features/dashboard/widgets/widgets";
import { Link } from "@/i18n/navigation";
import styles from "./widget.module.scss";

/** What every body gets besides its data. */
export interface BodyProps {
  widget: Widget;
  labels: ChartLabels;
  /** Props for a link to an issue: opens it the person's way (panel,
   *  page, tab) through `useIssueOpen`, like a list row. */
  issueLink: (ref: string) => {
    href: string;
    prefetch: boolean;
    onClick: (event: React.MouseEvent) => void;
  };
  /** A bucket key (`YYYY-MM-DD`) as an axis label. */
  bucketLabel: (key: string) => string;
  workspaceSlug: string;
  /** The element being edited (builder) — drawn marked. */
  activeElement?: string;
}

/** Marks a block as the element being edited. */
export function marked(active: string | undefined, id: string) {
  return { "data-active": active === id || undefined };
}

/** A small line chart; `null` values are skipped. */
export function Spark({
  values,
  color = "var(--spark)",
  area = false,
  bars = false,
}: {
  values: (number | null)[];
  color?: string;
  area?: boolean;
  /** Small columns instead of a line. */
  bars?: boolean;
}) {
  const known = values.filter((v): v is number => v !== null);
  if (known.length < 2) return null;
  if (bars) {
    const top = Math.max(1, ...known);
    const w = 100 / values.length;
    return (
      <svg
        className={styles.spark}
        viewBox="0 0 100 40"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        {values.map((v, i) =>
          v === null ? null : (
            <rect
              // biome-ignore lint/suspicious/noArrayIndexKey: one column per bucket, in order
              key={i}
              x={i * w + w * 0.15}
              width={w * 0.7}
              y={40 - (v / top) * 38}
              height={(v / top) * 38}
              rx={0.8}
              fill={color}
            />
          ),
        )}
      </svg>
    );
  }
  const max = Math.max(...known);
  const min = Math.min(...known);
  const span = max - min || 1;
  const step = 100 / Math.max(1, values.length - 1);
  const points = values.flatMap((v, i) =>
    v === null ? [] : [[i * step, 36 - ((v - min) / span) * 32] as const],
  );
  const line = points.map(([x, y], i) => `${i ? "L" : "M"}${x} ${y}`).join(" ");
  return (
    <svg
      className={styles.spark}
      viewBox="0 0 100 40"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {area && (
        <path
          d={`${line} L${points[points.length - 1][0]} 40 L${points[0][0]} 40Z`}
          fill={color}
          opacity={0.18}
        />
      )}
      <path
        d={line}
        fill="none"
        stroke={color}
        strokeWidth={2.5}
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/** Three labels under a time axis: first, middle, last. */
export function TimeAxis({
  keys,
  label,
}: {
  keys: string[];
  label: (key: string) => string;
}) {
  if (keys.length === 0) return null;
  const picks = [
    ...new Set([0, Math.floor((keys.length - 1) / 2), keys.length - 1]),
  ];
  return (
    <div className={`${styles.axis} ${styles.noShort}`}>
      {picks.map((i) => (
        <span key={keys[i]}>{label(keys[i])}</span>
      ))}
    </div>
  );
}

/** "All members →" at the widget's foot. */
export function WidgetFooterLink({
  href,
  label,
}: {
  href: string | null;
  label: string;
}) {
  if (!href) return null;
  return (
    <Link href={href} className={`${styles.more} ${styles.noS}`}>
      {label}
      <Icon icon="lucide:arrow-right" width={13} />
    </Link>
  );
}
