"use client";

import { Icon } from "@iconify/react";
import { useFormatter } from "next-intl";
import type { StatusCategory } from "@/lib/status-category";
import { priorityIcon, priorityTone, statusIcon } from "@/lib/workflow-values";
import { useWorkflowValues } from "@/lib/workflow-values-context";
import styles from "./issueIcons.module.scss";

/** Neutral tone when neither the caller nor the workspace knows a color. */
const FALLBACK_STATUS_COLOR = "#8a9099";

// The icons come from the workspace's own values (BARY-281): a value's `icon`,
// else one by category (status) or rank (priority) — `lib/workflow-values`.
// The workspace layout provides the values; outside it (the public share
// page) the caller passes `icon`/`category` itself.

// ---- Status icon: tinted with the workspace's colour for that status ----
export function StatusIcon({
  status,
  size = 15,
  color,
  icon,
  category,
}: {
  /** The status key (`Issue.status`). */
  status: string;
  size?: number;
  /** Color of the status; defaults to the workspace's. */
  color?: string;
  /** The status's own icon, where no workspace values are provided. */
  icon?: string | null;
  /** Its category, likewise. */
  category?: StatusCategory;
}) {
  const known = useWorkflowValues().statuses.find((s) => s.id === status);
  const row = known ?? (category ? { icon, category } : null);
  return (
    <Icon
      icon={icon || statusIcon(row)}
      width={size}
      color={color ?? known?.color ?? FALLBACK_STATUS_COLOR}
      className={styles.icon}
      aria-hidden="true"
    />
  );
}

// ---- Priority icon: signal bars ----
export function PriorityIcon({
  priority,
  size = 15,
  icon,
  urgent,
}: {
  /** The level (`Issue.priority`). */
  priority: number;
  size?: number;
  /** The priority's own icon, where no workspace values are provided. */
  icon?: string | null;
  /** Whether it is marked urgent, likewise. */
  urgent?: boolean;
}) {
  const p = typeof priority === "number" ? priority : 0;
  const { priorities } = useWorkflowValues();
  const known = priorities.find((x) => x.id === p);
  const list =
    known || urgent === undefined
      ? priorities
      : [...priorities, { id: p, urgent, icon: icon ?? null, projectId: null }];
  const row = known ?? list.find((x) => x.id === p);
  const tone = priorityTone(p, row);

  return (
    <Icon
      icon={icon || priorityIcon(p, list)}
      width={size}
      className={`${styles.icon} ${styles[tone]}`}
      aria-hidden="true"
    />
  );
}

// ---- Story points badge: hash + number, same neutral tone as an id ----
export function StoryPointsBadge({
  points,
  size = 12,
}: {
  points: number;
  size?: number;
}) {
  return (
    <span className={styles.tag} title="Story points">
      <Icon
        icon="lucide:hash"
        width={size}
        className={styles.icon}
        aria-hidden="true"
      />
      {points}
    </span>
  );
}

// ---- Due date badge: calendar + short date, red once the day has passed ----
export function DueDateBadge({
  dueDate,
  size = 12,
}: {
  /** Epoch ms. */
  dueDate: number;
  size?: number;
}) {
  const format = useFormatter();
  const overdue = dueDate < Date.now();
  return (
    <span
      className={overdue ? `${styles.tag} ${styles.overdue}` : styles.tag}
      title={format.dateTime(dueDate, { dateStyle: "long" })}
    >
      <Icon
        icon="lucide:calendar"
        width={size}
        className={styles.icon}
        aria-hidden="true"
      />
      {format.dateTime(dueDate, { month: "short", day: "numeric" })}
    </span>
  );
}

// ---- Label icon: filled dot in the label's colour, same glyph as the sidebar ----
export function LabelIcon({
  color,
  size = 15,
}: {
  color: string;
  size?: number;
}) {
  return (
    <Icon
      icon="material-symbols:circle"
      width={size}
      color={color}
      className={styles.icon}
      aria-hidden="true"
    />
  );
}

// ---- Label dots: stand-in for a multi-label selection ----
/**
 * Up to three label colours side by side. Deliberately without overlap: the
 * ring that would need to separate overlapping dots would have to take the
 * background color of its container — and that changes as soon as a chip
 * enters the selected state.
 */
export function LabelDots({
  labels,
  size = 11,
}: {
  labels: { id: string; color: string }[];
  size?: number;
}) {
  return (
    <span className={styles.labelDots}>
      {labels.slice(0, 3).map((l) => (
        <LabelIcon key={l.id} color={l.color} size={size} />
      ))}
    </span>
  );
}

// ---- Type icon: the type's own icon, else a geometric glyph ----
// The glyphs are drawn for the five default types and are only their look;
// any other type without an icon gets the rounded square.
export function TypeIcon({
  type,
  size = 14,
  color,
  icon,
}: {
  /** The type key (`Issue.type`). */
  type: string;
  size?: number;
  /** Color of the issue type; defaults to the workspace's. */
  color?: string;
  /** The type's own icon, where no workspace values are provided. */
  icon?: string | null;
}) {
  const known = useWorkflowValues().types.find((t) => t.id === type);
  color ??= known?.color ?? "#686d76";
  const own = icon || known?.icon;
  if (own)
    return (
      <Icon
        icon={own}
        width={size}
        color={color}
        className={styles.icon}
        aria-hidden="true"
      />
    );
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 16 16",
    className: styles.icon,
  };

  if (type === "feature")
    return (
      <svg {...common} aria-hidden="true">
        <path d="M8 1.4 14.6 8 8 14.6 1.4 8Z" fill={color} />
      </svg>
    );
  if (type === "bug")
    return (
      <svg {...common} aria-hidden="true">
        <circle
          cx="8"
          cy="8"
          r="5.4"
          fill="none"
          stroke={color}
          strokeWidth="2"
        />
        <circle cx="8" cy="8" r="1.8" fill={color} />
      </svg>
    );
  if (type === "improvement")
    return (
      <svg {...common} aria-hidden="true">
        <path d="M8 2.2 14.2 13.4H1.8Z" fill={color} />
      </svg>
    );
  if (type === "task")
    return (
      <svg {...common} aria-hidden="true">
        <rect
          x="2.3"
          y="2.3"
          width="11.4"
          height="11.4"
          rx="3.2"
          fill={color}
        />
        <path
          d="M5.2 8 7.2 10 11 5.8"
          fill="none"
          stroke="#fff"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  // chore / fallback
  return (
    <svg {...common} aria-hidden="true">
      <rect
        x="2.6"
        y="2.6"
        width="10.8"
        height="10.8"
        rx="3"
        fill="none"
        stroke={color}
        strokeWidth="2"
      />
    </svg>
  );
}
