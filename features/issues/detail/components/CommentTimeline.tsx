"use client";

import { Icon } from "@iconify/react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import {
  auditActionMeta,
  TargetLabel,
} from "@/features/audit/components/AuditLog/AuditLog";
import { type AuditEntry, actorDisplayName } from "@/lib/audit/actions";
import { useTimeAgo } from "@/lib/utils/useTimeAgo";
import type { Comment } from "@/types";
import styles from "../issueDetail.module.scss";
import {
  answersMe,
  CommentItem,
  type CommentSharedProps,
  ReplyQuote,
} from "./CommentThread";

/** This many entries show at first; the older ones wait behind a button. */
const PAGE = 40;

/** Up to this many changes in a row show one by one. */
const RUN_SHOWN = 3;

export type TimelineFilter = "all" | "comments" | "changes";

type Entry =
  | { kind: "comment"; comment: Comment; time: number }
  | { kind: "change"; entry: AuditEntry; time: number };

type Row =
  | Entry
  | { kind: "run"; entries: AuditEntry[]; time: number }
  | { kind: "day"; label: string; time: number };

interface Props extends CommentSharedProps {
  comments: Comment[];
  activity: AuditEntry[];
  commentsById: Map<string, Comment>;
  filter: TimelineFilter;
  newest: boolean;
  /** A `?comment=` link: every entry shows, so the jump finds it. */
  highlightId: string | null;
  workspaceId: string;
  onStartReply: (commentId: string) => void;
}

/**
 * The timeline: every comment — replies included — and every change of the
 * issue, one after the other by time on one line, with a marker per day. A
 * reply stands where it was written and quotes what it answers.
 */
export function CommentTimeline({
  comments,
  activity,
  commentsById,
  filter,
  newest,
  highlightId,
  workspaceId,
  onStartReply,
  ...shared
}: Props) {
  const t = useTranslations();
  const format = useFormatter();
  const [all, setAll] = useState(false);
  const [openRuns, setOpenRuns] = useState<Set<string>>(new Set());

  const entries: Entry[] = [
    ...(filter === "changes" ? [] : comments).map((comment) => ({
      kind: "comment" as const,
      comment,
      time: comment.time,
    })),
    // A comment stands there itself: its log line would only repeat it.
    ...(filter === "comments" ? [] : activity)
      .filter((entry) => !entry.action.startsWith("issue.comment."))
      .map((entry) => ({
        kind: "change" as const,
        entry,
        time: new Date(entry.createdAt).getTime(),
      })),
  ].sort((a, b) => a.time - b.time);

  const showAll = all || !!highlightId;
  const shown = showAll ? entries : entries.slice(-PAGE);
  const hidden = entries.length - shown.length;

  // Changes that follow each other become one run.
  const grouped: Row[] = [];
  for (const entry of shown) {
    const last = grouped.at(-1);
    if (entry.kind === "comment") grouped.push(entry);
    else if (last?.kind === "run") last.entries.push(entry.entry);
    else if (last?.kind === "change") {
      grouped[grouped.length - 1] = {
        kind: "run",
        entries: [last.entry, entry.entry],
        time: last.time,
      };
    } else grouped.push(entry);
  }
  if (newest) grouped.reverse();

  // A marker wherever the day changes, in reading order.
  const dayOf = (time: number) => new Date(time).toDateString();
  const today = new Date();
  const yesterday = new Date(today.getTime() - 86_400_000);
  const dayLabel = (time: number) => {
    const day = dayOf(time);
    if (day === today.toDateString()) return t("comments.today");
    if (day === yesterday.toDateString()) return t("comments.yesterday");
    return format.dateTime(time, {
      day: "numeric",
      month: "long",
      ...(new Date(time).getFullYear() !== today.getFullYear() && {
        year: "numeric",
      }),
    });
  };
  const rows: Row[] = [];
  for (const row of grouped) {
    if (!rows.length || dayOf(rows.at(-1)?.time ?? 0) !== dayOf(row.time))
      rows.push({ kind: "day", label: dayLabel(row.time), time: row.time });
    rows.push(row);
  }

  const older = hidden > 0 && (
    <Button
      variant="text"
      size="sm"
      type="button"
      className={styles.timelineOlder}
      onClick={() => setAll(true)}
    >
      {t("comments.earlierEntries", { count: hidden })}
    </Button>
  );

  if (!rows.length)
    return (
      <p className={styles.commentsEmpty}>{t("comments.emptyTimeline")}</p>
    );

  return (
    <>
      {!newest && older}
      <ol className={styles.timeline}>
        {rows.map((row, index) => {
          if (row.kind === "day")
            return (
              <li
                key={`day-${row.time}`}
                className={styles.timelineDay}
                aria-hidden="true"
              >
                <span>{row.label}</span>
              </li>
            );
          if (row.kind === "change")
            return (
              <li key={row.entry.id}>
                <Change entry={row.entry} workspaceId={workspaceId} />
              </li>
            );
          if (row.kind === "run") {
            const key = row.entries[0].id;
            const open = openRuns.has(key) || row.entries.length <= RUN_SHOWN;
            const ordered = newest ? [...row.entries].reverse() : row.entries;
            const actors = new Set(row.entries.map((e) => e.actorLabel));
            return (
              <li key={`run-${key}`} className={styles.timelineRun}>
                {open ? (
                  ordered.map((entry) => (
                    <Change
                      key={entry.id}
                      entry={entry}
                      workspaceId={workspaceId}
                    />
                  ))
                ) : (
                  <button
                    type="button"
                    className={styles.timelineChange}
                    onClick={() =>
                      setOpenRuns((current) => new Set(current).add(key))
                    }
                  >
                    <span className={styles.timelineMarker}>
                      <Icon icon="lucide:history" width={14} />
                    </span>
                    <span>
                      {actors.size === 1
                        ? t("comments.changesBy", {
                            count: row.entries.length,
                            name: actorDisplayName(row.entries[0].actorLabel),
                          })
                        : t("comments.changes", {
                            count: row.entries.length,
                          })}{" "}
                      <b>{t("comments.showChanges")}</b>
                    </span>
                  </button>
                )}
              </li>
            );
          }
          const { comment } = row;
          const parent = comment.parentId
            ? commentsById.get(comment.parentId)
            : undefined;
          const before = rows[index - 1];
          const above =
            !!parent &&
            before?.kind === "comment" &&
            before.comment.id === parent.id;
          const quoted = comment.parentId && (
            <ReplyQuote
              parent={parent}
              members={shared.members}
              short={above}
            />
          );
          return (
            <li key={comment.id}>
              <CommentItem
                {...shared}
                comment={comment}
                replyInMenu
                onStartReply={onStartReply}
                toMe={answersMe(comment, parent, shared.me)}
                replyingTo={above && quoted}
                quote={!above && quoted}
              />
            </li>
          );
        })}
      </ol>
      {newest && older}
    </>
  );
}

/** One change, in one line: who did what, and when. */
function Change({
  entry,
  workspaceId,
}: {
  entry: AuditEntry;
  workspaceId: string;
}) {
  const t = useTranslations();
  const timeAgo = useTimeAgo();
  const format = useFormatter();
  const meta = auditActionMeta(entry.action);
  const at = new Date(entry.createdAt);
  return (
    <div className={styles.timelineChange}>
      <span className={styles.timelineMarker}>
        <Icon icon={meta.icon} width={14} aria-hidden="true" />
      </span>
      <span>
        <b>{actorDisplayName(entry.actorLabel)}</b>{" "}
        {meta.message ? t(`audit.action.${meta.message}`) : entry.action}{" "}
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
        <time
          className={styles.timelineTime}
          dateTime={at.toISOString()}
          title={format.dateTime(at, {
            dateStyle: "medium",
            timeStyle: "short",
          })}
          suppressHydrationWarning
        >
          {timeAgo(at.getTime())}
        </time>
      </span>
    </div>
  );
}
