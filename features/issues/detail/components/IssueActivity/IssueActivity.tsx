"use client";

import { Icon } from "@iconify/react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { Avatar } from "@/components/ui/atoms/Avatar/Avatar";
import { Button } from "@/components/ui/atoms/Button/Button";
import {
  auditActionMeta,
  TargetLabel,
} from "@/features/audit/components/AuditLog/AuditLog";
import {
  ACTIVITY_KINDS,
  type ActivityItem,
  type ActivityKind,
  activityItems,
  mergeActivity,
} from "@/features/issues/activity/activity";
import type { IssueWidgetConfig } from "@/features/issues/widgets/model/issue-widgets";
import { type AuditEntry, actorDisplayName } from "@/lib/audit/actions";
import { useTimeAgo } from "@/lib/utils/useTimeAgo";
import styles from "./issueActivity.module.scss";

/** The newest this many show by themselves; the rest behind a button. */
const SHOWN = 8;

interface Props {
  activity: AuditEntry[];
  /** To link the issues a change names. */
  workspaceId: string;
  /** The widget's settings: list, times, folding, filter. */
  config?: IssueWidgetConfig;
}

/**
 * The issue's activity: what changed, who did it, when. Three ways to list
 * it — two lines each, along a line by day, or one line each — and runs of
 * the same change by the same person folded into one line (the labels
 * someone clicked through in a minute are one change, not nine). The newest
 * show by themselves; a filter by kind of change on request.
 */
export function IssueActivity({ activity, workspaceId, config }: Props) {
  const t = useTranslations("issueActivity");
  const view = config?.log ?? "list";
  const items = (config?.unmerged ? activityItems : mergeActivity)(activity);
  const [kind, setKind] = useState<ActivityKind | "all">("all");
  const [all, setAll] = useState(false);

  if (!activity.length) return <p className={styles.empty}>{t("empty")}</p>;

  const kinds = ACTIVITY_KINDS.filter((k) => items.some((i) => i.kind === k));
  const picked = kind === "all" ? items : items.filter((i) => i.kind === kind);
  const shown = all ? picked : picked.slice(0, SHOWN);
  const row = (item: ActivityItem) => (
    <Change
      key={item.entry.id}
      item={item}
      view={view}
      config={config}
      workspaceId={workspaceId}
    />
  );

  return (
    <div className={styles.activity} data-view={view}>
      {config?.kindFilter && kinds.length > 1 && (
        <fieldset className={styles.filter} aria-label={t("filter")}>
          {(["all", ...kinds] as const).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={kind === option}
              onClick={() => {
                setKind(option);
                setAll(false);
              }}
            >
              {t(`kind_${option}`)}
            </button>
          ))}
        </fieldset>
      )}
      {!picked.length ? (
        <p className={styles.empty}>{t("filtered")}</p>
      ) : view === "timeline" ? (
        <ol className={styles.days}>
          {byDay(shown).map(([day, entries]) => (
            <li key={day.toISOString()}>
              <DayHeading day={day} />
              <ol className={styles.rail}>{entries.map(row)}</ol>
            </li>
          ))}
        </ol>
      ) : (
        <ul className={styles.list}>{shown.map(row)}</ul>
      )}
      {picked.length > SHOWN && (
        <Button
          variant="text"
          size="sm"
          type="button"
          className={styles.more}
          aria-expanded={all}
          onClick={() => setAll(!all)}
        >
          {all
            ? t("showLess")
            : t("showOlder", { count: picked.length - SHOWN })}
        </Button>
      )}
    </div>
  );
}

/** One change: what, to what, by whom, when. */
function Change({
  item,
  view,
  config,
  workspaceId,
}: {
  item: ActivityItem;
  view: "list" | "timeline" | "compact";
  config?: IssueWidgetConfig;
  workspaceId: string;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const timeAgo = useTimeAgo();
  const { entry, count } = item;
  const action = auditActionMeta(entry.action);
  const who = actorDisplayName(entry.actorLabel);
  const when = config?.when ?? "relative";
  const absolute = format.dateTime(entry.createdAt, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  const relative = timeAgo(entry.createdAt.getTime());
  const time = (
    <time
      dateTime={entry.createdAt.toISOString()}
      title={absolute}
      suppressHydrationWarning
    >
      {when === "relative"
        ? relative
        : when === "absolute"
          ? absolute
          : `${relative} · ${absolute}`}
    </time>
  );
  const avatar = (
    <Avatar
      avatar={
        entry.actorColor
          ? {
              name: who,
              color: entry.actorColor,
              image: entry.actorAvatarUrl ?? undefined,
            }
          : null
      }
      shape="circle"
      size={16}
      fontSize={9}
      placeholder
      placeholderLabel={who}
    />
  );

  return (
    <li className={styles.change} data-kind={item.kind}>
      <span className={styles.icon} aria-hidden="true">
        <Icon icon={action.icon} width={view === "compact" ? 14 : 15} />
      </span>
      <span className={styles.what}>
        <span className={styles.line}>
          <span className={styles.name}>
            {action.message
              ? t(`audit.action.${action.message}`)
              : entry.action}
          </span>
          {entry.targetLabel && (
            <TargetLabel
              text={entry.targetLabel}
              action={entry.action}
              meta={entry.meta}
              personColor={entry.personColor}
              workspaceSlug={workspaceId}
              projectRef={entry.projectRef}
              workspaceRef={entry.workspaceRef}
              hideRef
            />
          )}
          {count > 1 && (
            <span
              className={styles.count}
              title={t("issueActivity.merged", { count })}
            >
              {count}×
            </span>
          )}
        </span>
        {view !== "compact" && (
          <span className={styles.who} suppressHydrationWarning>
            {avatar}
            <span className={styles.person}>{who}</span>
            <span aria-hidden="true">·</span>
            {time}
          </span>
        )}
      </span>
      {view === "compact" && (
        <span className={styles.who} suppressHydrationWarning>
          <span className={styles.person} title={who}>
            {avatar}
          </span>
          {time}
        </span>
      )}
    </li>
  );
}

/** Today and yesterday by name, other days by date. */
function DayHeading({ day }: { day: Date }) {
  const t = useTranslations("issueActivity");
  const format = useFormatter();
  const today = startOfDay(new Date());
  const ago = Math.round((today.getTime() - day.getTime()) / 86_400_000);
  return (
    <h4 className={styles.day} suppressHydrationWarning>
      {ago === 0
        ? t("today")
        : ago === 1
          ? t("yesterday")
          : format.dateTime(day, {
              day: "numeric",
              month: "long",
              ...(day.getFullYear() !== today.getFullYear() && {
                year: "numeric",
              }),
            })}
    </h4>
  );
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/** The items by the day they happened on, in the order they came. */
function byDay(items: ActivityItem[]): [Date, ActivityItem[]][] {
  const days: [Date, ActivityItem[]][] = [];
  for (const item of items) {
    const day = startOfDay(item.entry.createdAt);
    const last = days.at(-1);
    if (last && last[0].getTime() === day.getTime()) last[1].push(item);
    else days.push([day, [item]]);
  }
  return days;
}
