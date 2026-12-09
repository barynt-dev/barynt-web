"use client";

import { Icon } from "@iconify/react";
import { useFormatter, useTranslations } from "next-intl";
import {
  type ComponentType,
  type CSSProperties,
  type ReactNode,
  useEffect,
  useState,
} from "react";
import { Avatar } from "@/components/ui/atoms/Avatar/Avatar";
import { RichText } from "@/components/ui/atoms/RichText/RichText";
import {
  setIssueParent,
  setIssueWatching,
} from "@/features/issues/data/actions";
import { IssueCustomFields } from "@/features/issues/detail/components/IssueCustomFields";
import {
  PriorityIcon,
  StatusIcon,
  TypeIcon,
} from "@/features/issues/fields/IssueIcons/IssueIcons";
import { useIssueOpen } from "@/features/issues/navigation/issue-links";
import type { IssueComposerData, IssuePatch } from "@/features/issues/types";
import {
  type IssueListRow,
  loadIssueWidgetList,
  loadIssueWidgetNumber,
} from "@/features/issues/widgets/issue-widget-actions";
import {
  noticeFingerprint,
  noticeVerdict,
} from "@/features/issues/widgets/model/issue-notice";
import { hasNothingToShow } from "@/features/issues/widgets/model/issue-presence";
import {
  ISSUE_BLOCKER_VIEWS,
  ISSUE_NOTE_ICONS,
  type IssueAddedField,
  type IssueBannerWarning,
  type IssueBlockerView,
  type IssueCustomKind,
  type IssueInsight,
  type IssueListMatch,
  type IssueListSource,
  type IssueWidgetConfig,
  issueAddedKind,
  issueListSources,
  issueListStyle,
  issueRowView,
  NOTICE_TONE_ICONS,
} from "@/features/issues/widgets/model/issue-widgets";
import { Link } from "@/i18n/navigation";
import { markLocalMutation } from "@/lib/realtime/localMutation";
import { fromMarkdown } from "@/lib/richtext";
import { isClosedCategory } from "@/lib/status-category";
import { useUI } from "@/lib/ui-store";
import { fullName } from "@/lib/utils/string";
import type { IssueDetail, LinkedIssue } from "@/types";
import { sampleIssue } from "../gallery/sampleIssue";
import { issueLinksView } from "./IssueLinks";
import styles from "./issueExtraWidget.module.scss";
import { useCardCollapse } from "./useCardCollapse";

interface Props {
  field: IssueAddedField;
  config: IssueWidgetConfig | undefined;
  issue: IssueDetail;
  data: IssueComposerData;
  /** Brings the issue up to date after the widget changed it. */
  onRefresh?: () => void | Promise<void>;
  /** Changes the issue — for a widget that edits its values. */
  onPatch?: (patch: IssuePatch) => void;
  /** Arranging: a widget with nothing to show shows an example instead, so
   *  it can be sized and coloured. */
  examples?: boolean;
  /** In the widget gallery: shown instead of asking the server. */
  preview?: {
    list: { rows: IssueListRow[]; total: number };
    number: number;
  };
}

const DAY = 86_400_000;

/**
 * The widgets a layout adds beyond the issue's own fields. One with nothing
 * to show marks itself `data-widget-empty`; outside edit mode the layout
 * hides it (see `issueDetail.module.scss`).
 */
export function IssueExtraWidget({
  field,
  config,
  issue,
  data,
  onRefresh,
  onPatch,
  preview,
  examples,
}: Props) {
  const t = useTranslations("issueWidgets");
  const tw = useTranslations("widgets");
  const kind = issueAddedKind(field);
  const widgetView = issueWidgetViews[kind];
  if (examples && hasNothingToShow(kind, issue, data, config)) {
    const sample = sampleIssue(
      issue,
      data,
      ([0, 1, 2, 3, 4, 5] as const).map((i) => tw(`sampleTitle_${i}`)),
    );
    const sampleConfig = widgetView.sample
      ? { ...config, ...widgetView.sample(t) }
      : config;
    return (
      <div className={styles.example}>
        <IssueExtraWidget
          field={field}
          config={sampleConfig}
          issue={sample}
          data={data}
        />
        <p className={styles.exampleWhy}>
          <span>{t("exampleBadge")}</span>
          {t(`exampleWhy_${kind}` as "exampleWhy_links")}
        </p>
      </div>
    );
  }
  return widgetView.render({
    field,
    config,
    issue,
    data,
    onRefresh,
    onPatch,
    preview,
  });
}

interface ContentSettingsProps {
  value?: IssueWidgetConfig;
  onChange: (patch: IssueWidgetConfig) => void;
}

interface IssueWidgetView {
  render: (props: Props) => ReactNode;
  sample?: (
    t: ReturnType<typeof useTranslations<"issueWidgets">>,
  ) => IssueWidgetConfig;
  Settings?: ComponentType<ContentSettingsProps>;
  Options?: ComponentType<{
    config: IssueWidgetConfig;
    onChange: (patch: IssueWidgetConfig) => void;
  }>;
}

export const issueWidgetViews: Readonly<
  Record<IssueInsight | IssueCustomKind, IssueWidgetView>
> = {
  progress: {
    render: ({ config, issue, data }) => (
      <Progress issue={issue} data={data} config={config} />
    ),
  },
  countdown: {
    render: ({ config, issue, data }) => (
      <Countdown issue={issue} data={data} config={config} />
    ),
  },
  statusTime: {
    render: ({ config, issue, data }) => (
      <StatusTime issue={issue} data={data} config={config} />
    ),
  },
  blockers: {
    render: ({ config, issue, data }) => (
      <Blockers
        issue={issue}
        data={data}
        view={ISSUE_BLOCKER_VIEWS.find((view) => view === config?.view)}
        warn={config?.warn}
        classic={issueListStyle(config) === "classic"}
      />
    ),
  },
  parent: {
    render: ({ config, issue, data, onRefresh }) => (
      <Parent
        issue={issue}
        data={data}
        view={ISSUE_BLOCKER_VIEWS.find((view) => view === config?.view)}
        classic={issueListStyle(config) === "classic"}
        onRefresh={onRefresh}
      />
    ),
  },
  people: {
    render: ({ config, issue, data }) => (
      <People issue={issue} data={data} config={config} />
    ),
  },
  watchers: {
    render: ({ issue, data, onRefresh, preview }) => (
      <Watchers
        issue={issue}
        data={data}
        onRefresh={preview ? undefined : onRefresh}
      />
    ),
  },
  family: { render: ({ issue, data }) => <Family issue={issue} data={data} /> },
  customFields: {
    render: ({ issue, data, onPatch, preview }) => (
      <div className={styles.stack}>
        <IssueCustomFields
          issue={issue}
          data={data}
          layout="aside"
          // In the gallery the values only show.
          onPatch={preview || !onPatch ? () => {} : onPatch}
        />
      </div>
    ),
  },
  notice: {
    render: ({ field, config, issue, data, preview }) => (
      <Notice
        field={field}
        config={config}
        issue={issue}
        data={data}
        preview={!!preview}
      />
    ),
  },
  note: { render: ({ config }) => <Note config={config} /> },
  links: issueLinksView,
  embed: { render: ({ config }) => <Embed config={config} /> },
  issues: {
    render: ({ config, issue, data, preview }) => (
      <IssueList
        issue={issue}
        data={data}
        config={config}
        preset={preview?.list}
      />
    ),
  },
  kpi: {
    render: ({ config, issue, preview }) => (
      <Kpi
        issue={issue}
        metric={config?.metric ?? "open"}
        preset={preview?.number}
      />
    ),
  },
};

type IssueProps = Pick<Props, "issue" | "data">;

function Empty({ children }: { children: string }) {
  return (
    <p className={styles.empty} data-widget-empty>
      {children}
    </p>
  );
}

const statusOf = (data: IssueComposerData, id: string) =>
  data.statuses.find((status) => status.id === id);

const isClosed = (data: IssueComposerData, id: string) =>
  isClosedCategory(statusOf(data, id)?.category);

type IssueRow = IssueListRow & { project: string };

/** One row per issue, drawn like the sub-issues': status, identifier, title
 *  and assignee. The blocker card names the status in words instead. */
function Issues({
  rows,
  data,
  current,
  named,
  classic,
  extra,
}: {
  rows: IssueRow[];
  data: IssueComposerData;
  current?: string;
  /** The status by name at the end, instead of icon and assignee. */
  named?: boolean;
  /** One framed list, instead of a row of its own for each. */
  classic?: boolean;
  /** More about a row, before its assignee. */
  extra?: (row: IssueRow) => React.ReactNode;
}) {
  const { linkProps } = useIssueOpen(data.workspaceId);
  return (
    <ul
      className={styles.rows}
      data-named={named || undefined}
      data-classic={classic || undefined}
    >
      {rows.map((row) => {
        const prefix = data.projects.find((p) => p.id === row.project)?.prefix;
        const identifier = `${prefix}-${row.key}`;
        const status = statusOf(data, row.status);
        const line = (
          <>
            {!named && (
              <span className={styles.status} title={status?.name}>
                <StatusIcon
                  status={row.status}
                  size={15}
                  color={status?.color}
                />
              </span>
            )}
            <span className={styles.id}>{identifier}</span>
            <span className={styles.name}>{row.title}</span>
            {extra?.(row)}
            {named ? (
              <span className={styles.meta}>
                <span className="dot" style={{ background: status?.color }} />
                <span>{status?.name}</span>
              </span>
            ) : (
              <Avatar
                avatar={data.members.find((m) => m.id === row.assignee) ?? null}
                size={20}
                placeholder
              />
            )}
          </>
        );
        return (
          <li key={row.id}>
            {row.id === current ? (
              <span className={styles.row} aria-current="true">
                {line}
              </span>
            ) : (
              <Link className={styles.row} {...linkProps(identifier)}>
                {line}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Up to this many sub-issues get a segment each; more are one bar. */
const SEGMENTS_MAX = 40;

/**
 * How far the sub-issues are: a figure, a bar (or a segment per sub-issue,
 * or a ring) and the counts. Its colour follows the widget's — accent or
 * background — unless the statuses' own or one of its own is chosen; see
 * `.progress` in the styles.
 */
function Progress({
  issue,
  data,
  config,
}: IssueProps & { config: IssueWidgetConfig | undefined }) {
  const t = useTranslations("issueWidgets");
  const total = issue.children.length;
  if (!total) return <Empty>{t("noSubIssues")}</Empty>;
  const states = issue.children.map((child) => {
    const category = statusOf(data, child.status)?.category;
    return isClosedCategory(category)
      ? "done"
      : category === "started"
        ? "started"
        : "open";
  });
  const counts = {
    done: states.filter((s) => s === "done").length,
    started: states.filter((s) => s === "started").length,
    open: states.filter((s) => s === "open").length,
  };
  const { done, started } = counts;
  const percent = Math.round((done / total) * 100);
  const complete = done === total;
  const shape =
    config?.barStyle === "segments" && total > SEGMENTS_MAX
      ? "bar"
      : (config?.barStyle ?? "bar");
  const percentFirst = config?.progressFigure === "percent";
  const meter = {
    role: "progressbar",
    "aria-valuemin": 0,
    "aria-valuemax": total,
    "aria-valuenow": done,
    "aria-valuetext": t("progressOf", { done, total }),
  } as const;

  const figure = (
    <p className={styles.figure}>
      <b>{percentFirst ? `${percent} %` : `${done}/${total}`}</b>
      <span>
        {complete ? (
          <>
            <Icon icon="lucide:circle-check" width={13} aria-hidden="true" />
            {t("allSubIssuesDone")}
          </>
        ) : (
          t("subIssuesDone")
        )}
      </span>
      {!complete && (
        <span className={styles.progressAside}>
          {percentFirst ? `${done}/${total}` : `${percent} %`}
        </span>
      )}
    </p>
  );
  const legend = !config?.noLegend && !complete && (
    <ul className={styles.keys}>
      {(["done", "started", "open"] as const)
        .filter((key) => counts[key])
        .map((key) => (
          <li key={key} data-part={key}>
            <span className={styles.progressDot} aria-hidden="true" />
            {t(`progress_${key}`)} <b>{counts[key]}</b>
          </li>
        ))}
    </ul>
  );

  return (
    <div
      className={`${styles.stack} ${styles.progress}`}
      data-shape={shape}
      data-bar-color={config?.barColor}
      data-bar-status={config?.barStatus}
      data-bar-size={config?.barSize}
      data-complete={complete || undefined}
    >
      {shape === "ring" ? (
        <div className={styles.ringRow}>
          <div className={styles.ring} {...meter}>
            <svg viewBox="0 0 36 36" aria-hidden="true">
              <circle
                className={styles.ringTrack}
                cx="18"
                cy="18"
                r={RING_R}
                pathLength={100}
              />
              <circle
                data-part="started"
                cx="18"
                cy="18"
                r={RING_R}
                pathLength={100}
                strokeDasharray={`${(started / total) * 100} 100`}
                strokeDashoffset={-(done / total) * 100}
              />
              <circle
                data-part="done"
                cx="18"
                cy="18"
                r={RING_R}
                pathLength={100}
                strokeDasharray={`${(done / total) * 100} 100`}
              />
            </svg>
            <b>
              {complete ? (
                <Icon icon="lucide:check" width={20} aria-hidden="true" />
              ) : percentFirst ? (
                `${percent}%`
              ) : (
                `${done}/${total}`
              )}
            </b>
          </div>
          <div className={styles.stack}>
            <p className={styles.figure}>
              <span>
                {complete
                  ? t("allSubIssuesDone")
                  : t("progressOf", { done, total })}
              </span>
            </p>
            {legend}
          </div>
        </div>
      ) : (
        <>
          {figure}
          <div className={styles.progressBar} {...meter}>
            {shape === "segments"
              ? (["done", "started", "open"] as const).flatMap((key) =>
                  Array.from({ length: counts[key] }, (_, i) => (
                    <span
                      // biome-ignore lint/suspicious/noArrayIndexKey: a segment is only its place
                      key={`${key}-${i}`}
                      data-part={key}
                    />
                  )),
                )
              : (["done", "started"] as const).map((key) => (
                  <span
                    key={key}
                    data-part={key}
                    style={{ width: `${(counts[key] / total) * 100}%` }}
                  />
                ))}
          </div>
          {legend}
        </>
      )}
    </div>
  );
}

/** The ring's radius in its 36-unit box: room for the thickest line. Its
 *  circles measure 100 (`pathLength`), so a share is its dash length. */
const RING_R = 15;

/**
 * The days until the issue is due, and how much of the time from its
 * creation to then has passed. Its colour is a traffic light — green, amber
 * close to the date, red once it has passed — or follows the widget's like
 * the progress widget's; see `.progress` and `.countdown` in the styles.
 */
function Countdown({
  issue,
  data,
  config,
}: IssueProps & { config: IssueWidgetConfig | undefined }) {
  const t = useTranslations("issueWidgets");
  const format = useFormatter();
  if (issue.dueDate === null) return <Empty>{t("noDueDate")}</Empty>;
  const now = new Date();
  // Due dates are stored as midnight UTC of their day.
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((issue.dueDate - today) / DAY);
  const closed = isClosed(data, issue.status);
  const span = Math.max(1, issue.dueDate - issue.created);
  const passed = closed
    ? 1
    : Math.min(1, Math.max(0, (Date.now() - issue.created) / span));
  const late = days < 0 && !closed;
  const tone = closed
    ? "done"
    : late
      ? "late"
      : days <= 2 || passed >= 0.8
        ? "soon"
        : "ok";
  const percent = Math.round(passed * 100);
  const percentFirst = config?.progressFigure === "percent";
  const shape = config?.barStyle === "ring" ? "ring" : "bar";
  const date = (at: number) =>
    format.dateTime(at, { day: "numeric", month: "short", timeZone: "UTC" });
  const left = closed
    ? t("countdownDone")
    : days === 0
      ? t("dueToday")
      : t(days < 0 ? "daysOver" : "daysLeft", { count: Math.abs(days) });
  // On its own, away from the big number: with the number.
  const counted =
    closed || days === 0
      ? left
      : t(days < 0 ? "daysOverCount" : "daysLeftCount", {
          count: Math.abs(days),
        });
  const meter = {
    role: "progressbar",
    "aria-valuemin": 0,
    "aria-valuemax": 100,
    "aria-valuenow": percent,
    "aria-valuetext": left,
  } as const;
  const big = closed ? (
    <Icon icon="lucide:circle-check" width={26} aria-hidden="true" />
  ) : percentFirst ? (
    `${percent} %`
  ) : (
    Math.abs(days)
  );
  const dates = !config?.noLegend && (
    <p className={styles.countdownDates}>
      <span>{t("countdownStart", { date: date(issue.created) })}</span>
      <span>{t("countdownDue", { date: date(issue.dueDate) })}</span>
    </p>
  );

  return (
    <div
      className={`${styles.stack} ${styles.progress} ${styles.countdown}`}
      data-shape={shape}
      data-tone={tone}
      data-late={late || undefined}
      data-bar-color={config?.barColor}
      data-bar-status={config?.barStatus}
      data-bar-size={config?.barSize}
      suppressHydrationWarning
    >
      {shape === "ring" ? (
        <div className={styles.ringRow}>
          <div className={styles.ring} {...meter} suppressHydrationWarning>
            <svg viewBox="0 0 36 36" aria-hidden="true">
              <circle
                className={styles.ringTrack}
                cx="18"
                cy="18"
                r={RING_R}
                pathLength={100}
              />
              <circle
                data-part="done"
                cx="18"
                cy="18"
                r={RING_R}
                pathLength={100}
                strokeDasharray={`${percent} 100`}
                suppressHydrationWarning
              />
            </svg>
            <b suppressHydrationWarning>
              {closed ? (
                <Icon icon="lucide:check" width={20} aria-hidden="true" />
              ) : percentFirst ? (
                `${percent}%`
              ) : (
                Math.abs(days)
              )}
            </b>
          </div>
          <div className={styles.stack}>
            <p className={styles.figure}>
              <span suppressHydrationWarning>
                {percentFirst ? counted : left}
              </span>
            </p>
            {dates}
          </div>
        </div>
      ) : (
        <>
          <p className={styles.figure}>
            <b suppressHydrationWarning>{big}</b>
            <span suppressHydrationWarning>
              {percentFirst && !closed ? t("timePassed") : left}
            </span>
            {/* The other figure; the due date only while the dates below
                are hidden. */}
            {percentFirst && !closed ? (
              <span className={styles.progressAside} suppressHydrationWarning>
                {counted}
              </span>
            ) : (
              config?.noLegend && (
                <span className={styles.progressAside}>
                  {date(issue.dueDate)}
                </span>
              )
            )}
          </p>
          <div
            className={styles.progressBar}
            {...meter}
            suppressHydrationWarning
          >
            <span
              data-part="done"
              style={{ width: `${percent}%` }}
              suppressHydrationWarning
            />
          </div>
          {dates}
        </>
      )}
    </div>
  );
}

/**
 * How long the issue has spent in which status: the whole time and a bar of
 * it — the statuses' shares, or their stints in order (`segments`), or a
 * ring. Coloured in the statuses' colours, or in shades of the widget's (or
 * the bar's own) colour, the longest strongest; see `.statusTime`.
 */
function StatusTime({
  issue,
  data,
  config,
}: IssueProps & { config: IssueWidgetConfig | undefined }) {
  const t = useTranslations("issueWidgets");
  const events = issue.statusEvents;
  if (!events.length) return <Empty>{t("noHistory")}</Empty>;
  const now = Date.now();
  const stints = events
    .map((event, index) => ({
      status: event.status,
      // Once done, the clock stops: that time isn't spent working.
      time:
        (events[index + 1]?.at ??
          (isClosed(data, event.status) ? event.at : now)) - event.at,
    }))
    .filter((stint) => stint.time > 0);
  const spent = new Map<string, number>();
  for (const { status, time } of stints)
    spent.set(status, (spent.get(status) ?? 0) + time);
  const parts = [...spent].sort(([, a], [, b]) => b - a);
  const total = parts.reduce((sum, [, time]) => sum + time, 0);
  if (!total) return <Empty>{t("noHistory")}</Empty>;
  const rank = new Map(parts.map(([status], index) => [status, index]));
  const duration = (time: number) =>
    time >= DAY
      ? t("days", { count: Math.round(time / DAY) })
      : t("hours", { count: Math.max(1, Math.round(time / 3_600_000)) });
  const last = events[events.length - 1];
  const current = isClosed(data, last.status) ? undefined : last;
  const name = (status: string) => statusOf(data, status)?.name ?? status;
  // The time in the status it is in now, if it still counts.
  const showCurrent = config?.timeFigure === "current" && current;
  const figure = showCurrent ? now - current.at : total;
  const label = showCurrent
    ? t("inStatus", { status: name(current.status) })
    : t("inTotal");
  const shape = config?.barStyle ?? "bar";
  const tone = (status: string) =>
    ({
      "--status": statusOf(data, status)?.color ?? "var(--outline)",
      "--rank": rank.get(status),
    }) as React.CSSProperties;

  const legend = !config?.noLegend && (
    <ul className={styles.keys}>
      {parts.map(([status, time]) => (
        <li
          key={status}
          data-rank
          data-current={status === current?.status || undefined}
          style={tone(status)}
        >
          <span className={styles.progressDot} aria-hidden="true" />
          {name(status)}
          <b suppressHydrationWarning>{duration(time)}</b>
        </li>
      ))}
    </ul>
  );
  const big = <b suppressHydrationWarning>{duration(figure)}</b>;

  let offset = 0;
  return (
    <div
      className={`${styles.stack} ${styles.progress} ${styles.statusTime}`}
      data-shape={shape}
      data-bar-color={config?.barColor}
      data-bar-status={config?.barStatus}
      data-bar-size={config?.barSize}
    >
      {shape === "ring" ? (
        <div className={styles.ringRow}>
          <div className={styles.ring}>
            <svg viewBox="0 0 36 36" aria-hidden="true">
              <circle
                className={styles.ringTrack}
                cx="18"
                cy="18"
                r={RING_R}
                pathLength={100}
              />
              {parts.map(([status, time]) => {
                const share = (time / total) * 100;
                const start = offset;
                offset += share;
                return (
                  <circle
                    key={status}
                    data-rank
                    style={tone(status)}
                    cx="18"
                    cy="18"
                    r={RING_R}
                    pathLength={100}
                    strokeDasharray={`${share} 100`}
                    strokeDashoffset={-start}
                    suppressHydrationWarning
                  />
                );
              })}
            </svg>
            <Icon icon="lucide:timer" width={20} aria-hidden="true" />
          </div>
          <div className={styles.stack}>
            <p className={styles.figure}>
              {big}
              <span>{label}</span>
            </p>
            {legend}
          </div>
        </div>
      ) : (
        <>
          <p className={styles.figure}>
            {big}
            <span>{label}</span>
          </p>
          <div className={styles.progressBar} aria-hidden="true">
            {(shape === "segments"
              ? stints.map((stint) => [stint.status, stint.time] as const)
              : parts
            ).map(([status, time], index) => (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: a stint is only its place in the order
                key={`${status}-${index}`}
                data-rank
                title={`${name(status)} · ${duration(time)}`}
                // The time runs on between the server's render and this one.
                suppressHydrationWarning
                style={{
                  ...tone(status),
                  flexGrow: Math.round((time / total) * 1000) / 10,
                }}
              />
            ))}
          </div>
          {legend}
        </>
      )}
    </div>
  );
}

type BlockTone = "waiting" | "blocking" | "parent";

/** What a card, banner or list leads with. */
const TONE_ICON: Record<BlockTone, string> = {
  waiting: "lucide:octagon-x",
  blocking: "lucide:octagon-x",
  parent: "lucide:corner-left-up",
};

/** Both directions: what holds this issue up, and what it holds up itself.
 *  Done issues neither block nor wait. */
function Blockers({
  issue,
  data,
  view = "card",
  warn = "both",
  classic,
}: IssueProps & {
  view?: IssueBlockerView;
  warn?: IssueBannerWarning;
  classic?: boolean;
}) {
  const t = useTranslations("issueWidgets");
  const open = (direction: "incoming" | "outgoing") =>
    issue.relations
      .filter(
        (relation) =>
          relation.type === "BLOCKS" &&
          relation.direction === direction &&
          !isClosed(data, relation.issue.status),
      )
      .map(({ issue }) => issue);
  const blockedBy = open("incoming");
  // Only the banner can be limited to what holds this issue up.
  const quiet = view === "banner" && warn === "waiting";
  const blocks = quiet || isClosed(data, issue.status) ? [] : open("outgoing");
  const sides = [
    { tone: "waiting" as const, rows: blockedBy },
    { tone: "blocking" as const, rows: blocks },
  ].filter(({ rows }) => rows.length > 0);
  if (!sides.length)
    // Under its own heading the list needn't say whose message this is.
    return (
      <Empty>{t(view === "list" ? "noBlockersList" : "noBlockers")}</Empty>
    );
  const Side = {
    card: BlockerCard,
    banner: BlockerBanner,
    list: BlockerList,
  }[view];
  return (
    <div className={styles.stack}>
      {sides.map(({ tone, rows }) => (
        <Side
          key={tone}
          tone={tone}
          rows={rows}
          data={data}
          classic={classic}
        />
      ))}
    </div>
  );
}

interface BlockerSide {
  tone: BlockTone;
  rows: LinkedIssue[];
  data: IssueComposerData;
  /** The list view as one framed list. */
  classic?: boolean;
  /** Lets go of the rows: the parent can be unlinked from here. */
  onRemove?: () => void;
  removeLabel?: string;
}

function UnlinkButton({
  onRemove,
  label,
}: Pick<BlockerSide, "onRemove"> & { label?: string }) {
  if (!onRemove) return null;
  return (
    <button
      type="button"
      className={styles.unlink}
      aria-label={label}
      title={label}
      onClick={onRemove}
    >
      <Icon icon="lucide:x" width={14} aria-hidden="true" />
    </button>
  );
}

function BlockerList({
  tone,
  rows,
  data,
  classic,
  onRemove,
  removeLabel,
}: BlockerSide) {
  const t = useTranslations("issueWidgets");
  return (
    <div className={styles.blockerList} data-tone={tone}>
      <p>
        {t(`count_${tone}`, { count: rows.length })}
        <UnlinkButton onRemove={onRemove} label={removeLabel} />
      </p>
      <Issues data={data} rows={rows} classic={classic} />
    </div>
  );
}

function BlockerCard({
  tone,
  rows,
  data,
  classic,
  onRemove,
  removeLabel,
}: BlockerSide) {
  const t = useTranslations("issueWidgets");
  const fold = useCardCollapse();
  return (
    <section className={styles.blockerCard} data-tone={tone} {...fold.section}>
      <header {...fold.head}>
        <span className={styles.blockerTile} aria-hidden="true">
          <Icon icon={TONE_ICON[tone]} width={20} />
        </span>
        <div>
          <h4>{t(`cardTitle_${tone}`)}</h4>
          <p>{t(`cardText_${tone}`, { count: rows.length })}</p>
        </div>
        <UnlinkButton onRemove={onRemove} label={removeLabel} />
        {fold.toggle}
      </header>
      <Issues data={data} rows={rows} named classic={classic} />
    </section>
  );
}

/** One line: the first issue by name, the others behind "show all". */
function BlockerBanner({
  tone,
  rows,
  data,
  onRemove,
  removeLabel,
}: BlockerSide) {
  const t = useTranslations("issueWidgets");
  const { linkProps } = useIssueOpen(data.workspaceId);
  const [all, setAll] = useState(false);
  const [first] = rows;
  const prefix = data.projects.find((p) => p.id === first.project)?.prefix;
  const identifier = `${prefix}-${first.key}`;
  const status = statusOf(data, first.status);
  return (
    <div className={styles.blockerBanner} data-tone={tone}>
      <div className={styles.bannerLine}>
        <Icon icon={TONE_ICON[tone]} width={18} aria-hidden="true" />
        <b>{t(`banner_${tone}`)}</b>
        <span className={styles.id}>{identifier}</span>
        <span className={styles.name}>{first.title}</span>
        {rows.length > 1 && (
          <span className={styles.more}>
            {t("more", { count: rows.length - 1 })}
          </span>
        )}
        <span className={styles.bannerStatus}>
          <span className="dot" style={{ background: status?.color }} />
          {status?.name}
        </span>
        {rows.length > 1 ? (
          <button
            type="button"
            className={styles.bannerAction}
            aria-expanded={all}
            onClick={() => setAll(!all)}
          >
            {t(all ? "showLess" : "showAll")}
          </button>
        ) : (
          <Link className={styles.bannerAction} {...linkProps(identifier)}>
            {t("openIssue")}
          </Link>
        )}
        <UnlinkButton onRemove={onRemove} label={removeLabel} />
      </div>
      {/* The first one is named in the line already. */}
      {all && rows.length > 1 && (
        <Issues data={data} rows={rows.slice(1)} named />
      )}
    </div>
  );
}

/** The issue this one belongs to, as the blockers show theirs. Nothing
 *  above it, nothing to show. */
function Parent({
  issue,
  data,
  view = "card",
  classic,
  onRefresh,
}: IssueProps & {
  view?: IssueBlockerView;
  classic?: boolean;
  onRefresh?: () => void | Promise<void>;
}) {
  const t = useTranslations("issueWidgets");
  const tr = useTranslations("relations");
  const { toast } = useUI();
  const { parent } = issue;
  if (!parent) return <Empty>{t("noParent")}</Empty>;
  const Side = {
    card: BlockerCard,
    banner: BlockerBanner,
    list: BlockerList,
  }[view];
  const unlink = async () => {
    const result = await setIssueParent(issue.id, null);
    if ("error" in result) toast(result.error);
    else await onRefresh?.();
  };
  return (
    <Side
      tone="parent"
      rows={[parent]}
      data={data}
      classic={classic}
      onRemove={issue.access.canEdit ? unlink : undefined}
      removeLabel={tr("removeParent")}
    />
  );
}

/** The stack of avatars shows this many; the rest as `+N`. */
const STACK_MAX = 8;
/** Avatar sizes, by `barSize`, for the list, the stack and the tiles. */
const PEOPLE_SIZES = {
  thin: { list: 20, avatars: 24, tiles: 32 },
  normal: { list: 24, avatars: 30, tiles: 40 },
  thick: { list: 30, avatars: 38, tiles: 52 },
} as const;

/**
 * Who has to do with the issue: who it's assigned to, who created it, who
 * commented — and, on request, who changed it. Assignee and creator first,
 * then by how much each did. As rows, a stack of avatars with their number,
 * or tiles; the roles as chips, the assignee's in the widget's colour (or
 * one of its own, `barColor`).
 */
function People({
  issue,
  data,
  config,
}: IssueProps & { config: IssueWidgetConfig | undefined }) {
  const t = useTranslations("issueWidgets");
  const count = (ids: string[]) => {
    const counts = new Map<string, number>();
    for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
    return counts;
  };
  const comments = count(issue.comments.map((comment) => comment.author));
  const changes = count(
    config?.withEditors
      ? issue.activity.flatMap((entry) =>
          entry.actorId && entry.action !== "issue.comment.added"
            ? [entry.actorId]
            : [],
        )
      : [],
  );
  const done = (id: string) => (comments.get(id) ?? 0) + (changes.get(id) ?? 0);
  const weight = (id: string) =>
    id === issue.assignee ? 2 : id === issue.reporter ? 1 : 0;
  const ids = [
    ...new Set(
      [
        issue.assignee,
        issue.reporter,
        ...comments.keys(),
        ...changes.keys(),
      ].filter((id): id is string => !!id),
    ),
  ].sort((a, b) => weight(b) - weight(a) || done(b) - done(a));
  const people = ids.flatMap((id) => {
    const person = data.members.find((member) => member.id === id);
    return person ? [person] : [];
  });
  if (!people.length) return <Empty>{t("noPeople")}</Empty>;

  const assignee = people.find((person) => person.id === issue.assignee);
  const view = config?.peopleView ?? "list";
  const size = PEOPLE_SIZES[config?.barSize ?? "normal"][view];
  const showRoles = !config?.noLegend;
  const roles = (id: string) =>
    [
      id === issue.assignee && { key: "assignee", label: t("roleAssignee") },
      id === issue.reporter && { key: "reporter", label: t("roleReporter") },
      comments.get(id) && {
        key: "comments",
        label: t("roleComments", { count: comments.get(id) ?? 0 }),
      },
      changes.get(id) && {
        key: "changes",
        label: t("roleChanges", { count: changes.get(id) ?? 0 }),
      },
    ].filter((role) => !!role);
  const chips = (id: string) =>
    showRoles && (
      <span className={styles.roles}>
        {roles(id).map((role) => (
          <span key={role.key} className={styles.role} data-role={role.key}>
            {role.label}
          </span>
        ))}
      </span>
    );
  const title = (person: (typeof people)[number]) =>
    [fullName(person), ...roles(person.id).map((role) => role.label)].join(
      " · ",
    );

  return (
    <div
      className={`${styles.stack} ${styles.people}`}
      data-view={view}
      data-bar-color={config?.barColor}
    >
      {view === "avatars" ? (
        <>
          <p className={styles.figure}>
            <b>{people.length}</b>
            <span>{t("peopleInvolved", { count: people.length })}</span>
          </p>
          <ul className={styles.avatarStack}>
            {people.slice(0, STACK_MAX).map((person) => (
              <li
                key={person.id}
                title={title(person)}
                data-assignee={person.id === issue.assignee || undefined}
              >
                <Avatar avatar={person} size={size} />
              </li>
            ))}
            {people.length > STACK_MAX && (
              <li
                className={styles.stackMore}
                style={{ "--size": `${size}px` } as React.CSSProperties}
                title={people
                  .slice(STACK_MAX)
                  .map((person) => fullName(person))
                  .join(", ")}
              >
                +{people.length - STACK_MAX}
              </li>
            )}
          </ul>
          {showRoles && assignee && (
            <p className={styles.legend}>
              {t("assignedTo", { name: fullName(assignee) })}
            </p>
          )}
        </>
      ) : (
        <ul className={view === "tiles" ? styles.tiles : styles.rows}>
          {people.map((person) => (
            <li
              key={person.id}
              className={styles.person}
              title={view === "tiles" ? title(person) : undefined}
            >
              <Avatar avatar={person} size={size} />
              <span className={styles.name}>{fullName(person)}</span>
              {chips(person.id)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Who hears about the issue's comments and status changes, and a switch to
 * be one of them or not — the same as "Watch" in the issue's menu. Without
 * `onRefresh` (a preview, an example) the switch only shows.
 */
function Watchers({
  issue,
  data,
  onRefresh,
}: IssueProps & { onRefresh?: () => void | Promise<void> }) {
  const t = useTranslations("issueWidgets");
  const [busy, setBusy] = useState(false);
  const watching = !!issue.watching;
  const people = (issue.watchers ?? []).flatMap((id) => {
    const person = data.members.find((member) => member.id === id);
    return person ? [person] : [];
  });
  const toggle = async () => {
    if (!onRefresh || busy) return;
    setBusy(true);
    markLocalMutation();
    const result = await setIssueWatching(issue.id, !watching);
    if (!("error" in result)) await onRefresh();
    setBusy(false);
  };
  const role = (id: string) =>
    id === issue.assignee
      ? t("roleAssignee")
      : id === issue.reporter
        ? t("roleReporter")
        : t("roleWatching");

  return (
    <div className={`${styles.stack} ${styles.watchers}`}>
      <div className={styles.watchHead}>
        <p className={styles.figure}>
          <b>{people.length}</b>
          <span>{t("watchersCount", { count: people.length })}</span>
        </p>
        <button
          type="button"
          className={styles.watchToggle}
          aria-pressed={watching}
          disabled={!onRefresh || busy}
          onClick={toggle}
        >
          <Icon icon={watching ? "lucide:eye-off" : "lucide:eye"} width={14} />
          {watching ? t("unwatch") : t("watch")}
        </button>
      </div>
      {people.length > 0 ? (
        <ul className={styles.rows}>
          {people.map((person) => (
            <li
              key={person.id}
              className={styles.person}
              data-me={person.id === data.me.id || undefined}
            >
              <Avatar avatar={person} size={20} />
              <span className={styles.name}>{fullName(person)}</span>
              <span className={styles.role}>{role(person.id)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.legend}>{t("noWatchers")}</p>
      )}
    </div>
  );
}

function Family({ issue, data }: IssueProps) {
  const t = useTranslations("issueWidgets");
  const { parent } = issue;
  if (!parent) return <Empty>{t("noParent")}</Empty>;
  const self: LinkedIssue = {
    id: issue.id,
    key: issue.key,
    title: issue.title,
    status: issue.status,
    project: issue.project,
    assignee: issue.assignee,
    access: issue.access,
  };
  return (
    <div className={styles.stack}>
      <Issues data={data} rows={[parent]} />
      <div className={styles.children}>
        <Issues
          data={data}
          current={issue.id}
          rows={[...issue.siblings, self].sort((a, b) => a.key - b.key)}
        />
      </div>
    </div>
  );
}

/**
 * A text the layout carries for every issue — a definition of done, a
 * checklist, a hint. Written in Markdown: lists, tasks, bold, links come
 * out formatted. Plain, as a hint with a symbol, or as a quote.
 */
function Note({ config }: { config: IssueWidgetConfig | undefined }) {
  const t = useTranslations("issueWidgets");
  const text = config?.text;
  if (!text?.trim()) return <Empty>{t("noteEmpty")}</Empty>;
  const style = config?.noteStyle ?? "plain";
  return (
    <div
      className={styles.note}
      data-note-style={style}
      data-note-size={config?.noteSize ?? "normal"}
    >
      {style === "callout" && (
        <span className={styles.noteMark} aria-hidden="true">
          <Icon icon={config?.noteIcon ?? ISSUE_NOTE_ICONS[0]} width={16} />
        </span>
      )}
      <RichText value={fromMarkdown(text)} className={styles.noteText} />
    </div>
  );
}

/**
 * A notice every issue of the layout can carry — a banner like the blockers',
 * a card, or plain text — shown only where its rules hold, until its date,
 * and unless someone closed it. Whatever hides it stays in view while the
 * layout is arranged, with the reason (`noticeWhy` is for that only).
 */
function Notice({
  field,
  config,
  issue,
  data,
  preview,
}: IssueProps & {
  field: IssueAddedField;
  config: IssueWidgetConfig | undefined;
  preview?: boolean;
}) {
  const t = useTranslations("issueWidgets");
  const fold = useCardCollapse();
  const key = `barynt:notice:${issue.id}:${field}:${noticeFingerprint(config)}`;
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    try {
      setDismissed(localStorage.getItem(key) === "1");
    } catch {
      // Storage can be blocked: the notice just stays.
    }
  }, [key]);
  const remember = (on: boolean) => {
    setDismissed(on);
    try {
      if (on) localStorage.setItem(key, "1");
      else localStorage.removeItem(key);
    } catch {
      // As above.
    }
  };

  const text = config?.text?.trim();
  const headline = config?.headline?.trim();
  if (!text && !headline) return <Empty>{t("noticeEmpty")}</Empty>;

  const tone = config?.tone ?? "info";
  const view = issueRowView(field, config);
  const icon = config?.noteIcon ?? NOTICE_TONE_ICONS[tone];
  const verdict = noticeVerdict(
    config,
    issue,
    {
      categories: new Map(data.statuses.map((s) => [s.id, s.category])),
      now: Date.now(),
    },
    new Date().toLocaleDateString("sv-SE"),
  );
  const why = preview
    ? undefined
    : dismissed
      ? "noticeHiddenDismissed"
      : (
          {
            show: undefined,
            rules: "noticeHidden",
            until: "noticeHiddenUntil",
            closed: "noticeHiddenClosed",
          } as const
        )[verdict];

  const body = text && (
    <RichText value={fromMarkdown(text)} className={styles.noticeText} />
  );
  const button = config?.button?.label.trim() && (
    <a
      className={styles.bannerAction}
      href={config.button.url}
      target="_blank"
      rel="noopener noreferrer"
    >
      {config.button.label}
    </a>
  );
  const close = config?.dismissible && !preview && (
    <button
      type="button"
      className={styles.unlink}
      aria-label={t("noticeDismiss")}
      title={t("noticeDismiss")}
      onClick={() => remember(true)}
    >
      <Icon icon="lucide:x" width={14} aria-hidden="true" />
    </button>
  );

  const notice =
    view === "card" ? (
      <section
        className={styles.blockerCard}
        data-tone={tone}
        {...fold.section}
      >
        <header {...fold.head}>
          <span className={styles.blockerTile} aria-hidden="true">
            <Icon icon={icon} width={20} />
          </span>
          <div>
            <h4>{headline || t(`tone_${tone}`)}</h4>
          </div>
          {close}
          {fold.toggle}
        </header>
        {(body || button) && (
          <div className={styles.noticeBody}>
            {body}
            {button}
          </div>
        )}
      </section>
    ) : view === "banner" ? (
      <div className={styles.blockerBanner} data-tone={tone}>
        <div className={styles.bannerLine} data-notice>
          <Icon icon={icon} width={18} aria-hidden="true" />
          <div className={styles.noticeBody}>
            {headline && <b className={styles.noticeHeadline}>{headline}</b>}
            {body}
          </div>
          {button}
          {close}
        </div>
      </div>
    ) : (
      <div className={styles.noticeStandard} data-tone={tone}>
        <Icon icon={icon} width={18} aria-hidden="true" />
        <div className={styles.noticeBody}>
          {headline && <b className={styles.noticeHeadline}>{headline}</b>}
          {body}
          {button}
        </div>
        {close}
      </div>
    );

  if (!why) return notice;
  return (
    <>
      <div className={styles.noticeOff} data-notice-off>
        {notice}
      </div>
      <p className={styles.noticeWhy} data-widget-empty>
        {t(why)}
        {dismissed && (
          <button type="button" onClick={() => remember(false)}>
            {t("noticeRestore")}
          </button>
        )}
      </p>
    </>
  );
}

/** Framed as on the dashboard (`EmbedBody`): the page can't navigate the app
 *  and gets no camera, microphone or location. */
function Embed({ config }: { config: IssueWidgetConfig | undefined }) {
  const t = useTranslations("issueWidgets");
  const url = config?.url;
  if (!url) return <Empty>{t("setUp")}</Empty>;
  return (
    <div className={styles.stack}>
      {config.embed === "image" ? (
        // biome-ignore lint/performance/noImgElement: any outside address, not one `next/image` is set up for
        <img
          src={url}
          alt={new URL(url).hostname}
          className={styles.image}
          referrerPolicy="no-referrer"
          loading="lazy"
        />
      ) : (
        <iframe
          src={url}
          title={new URL(url).hostname}
          className={styles.frame}
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
          allow="fullscreen"
          referrerPolicy="strict-origin"
          loading="lazy"
        />
      )}
      {/* Some pages refuse to be framed and leave the box empty. */}
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className={styles.open}
      >
        {t("openPage")}
        <Icon icon="lucide:external-link" width={13} aria-hidden="true" />
      </a>
    </div>
  );
}

/** Asks the server, again whenever the issue or the question changes. */
function useLoaded<T>(key: string, load: () => Promise<T | null>, preset?: T) {
  const [result, setResult] = useState<{ key: string; value: T | null }>();
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` says what is asked
  useEffect(() => {
    if (preset !== undefined) return;
    let current = true;
    load()
      .catch(() => null)
      .then((value) => {
        if (current) setResult({ key, value });
      });
    return () => {
      current = false;
    };
  }, [key]);
  if (preset !== undefined) return preset;
  return result?.key === key ? result.value : undefined;
}

/** The labels a list's header names; the rest as `+N`. */
const MATCH_LABELS = 3;

/**
 * Other issues of the project that are like this one: they share all that
 * is chosen — a label, the assignee, the reporter, the type, the priority,
 * the status — or simply the project's latest. A header says what with the
 * values themselves ("Like NIM-2: Bug, UI · Fatima"); with labels, each row
 * shows those it shares and the most alike come first.
 */
function IssueList({
  issue,
  data,
  config,
  preset,
}: IssueProps & {
  config: IssueWidgetConfig | undefined;
  preset?: { rows: IssueListRow[]; total: number };
}) {
  const t = useTranslations("issueWidgets");
  const sources = issueListSources(config);
  const size = config?.listSize ?? 6;
  const withClosed = !!config?.withClosed;
  const loaded = useLoaded<{
    rows: IssueListRow[];
    total: number;
    missing?: IssueListMatch;
  }>(
    `${issue.id}:${issue.updated}:${sources.join()}:${size}:${withClosed}`,
    () => loadIssueWidgetList(issue.id, { sources, size, withClosed }),
    preset,
  );
  const prefix = data.projects.find((p) => p.id === issue.project)?.prefix;
  const own = `${prefix}-${issue.key}`;
  const labelOf = (id: string) => data.labels.find((label) => label.id === id);
  const member = (id: string | null) =>
    data.members.find((person) => person.id === id);
  const showsLabels = sources.includes("labels") && issue.labels.length > 1;

  /** What the issues share, with this issue's own value. */
  const criterion = (source: IssueListSource) => {
    switch (source) {
      case "labels": {
        const labels = issue.labels.flatMap((id) => labelOf(id) ?? []);
        return (
          <>
            {labels.slice(0, MATCH_LABELS).map((label) => (
              <span key={label.id} className={styles.matchValue}>
                <span className="dot" style={{ background: label.color }} />
                {label.name}
              </span>
            ))}
            {labels.length > MATCH_LABELS && (
              <span
                className={styles.matchValue}
                title={labels
                  .slice(MATCH_LABELS)
                  .map((label) => label.name)
                  .join(", ")}
              >
                +{labels.length - MATCH_LABELS}
              </span>
            )}
          </>
        );
      }
      case "assignee":
      case "reporter": {
        const person = member(
          source === "assignee" ? issue.assignee : issue.reporter,
        );
        return (
          person && (
            <span className={styles.matchValue}>
              <Avatar avatar={person} size={16} />
              {fullName(person)}
            </span>
          )
        );
      }
      case "type": {
        const type = data.issueTypes.find((type) => type.id === issue.type);
        return (
          <span className={styles.matchValue}>
            <TypeIcon type={issue.type} size={13} color={type?.color} />
            {type?.name ?? issue.type}
          </span>
        );
      }
      case "priority":
        return (
          <span className={styles.matchValue}>
            <PriorityIcon priority={issue.priority} size={13} />
            {data.priorities.find((p) => p.id === issue.priority)?.name}
          </span>
        );
      case "status": {
        const status = statusOf(data, issue.status);
        return (
          <span className={styles.matchValue}>
            <StatusIcon status={issue.status} size={13} color={status?.color} />
            {status?.name}
          </span>
        );
      }
      case "project":
        return null;
    }
  };

  const header = (
    <div className={styles.match}>
      <Icon
        icon={sources[0] === "project" ? "lucide:clock" : "lucide:equal"}
        width={14}
        aria-hidden="true"
      />
      {sources[0] === "project" ? (
        <span className={styles.matchLead}>{t("matchLatest")}</span>
      ) : (
        <>
          <span className={styles.matchLead}>
            {t("matchLead", { id: own })}
          </span>
          {sources.map((source) => (
            <span key={source} className={styles.matchPart}>
              <span className={styles.matchName}>{t(`match_${source}`)}</span>
              {criterion(source)}
            </span>
          ))}
        </>
      )}
    </div>
  );

  let body: React.ReactNode;
  if (loaded === undefined)
    body = <p className={styles.empty}>{t("loading")}</p>;
  else if (loaded === null) body = <Empty>{t("loadError")}</Empty>;
  else if (loaded.missing)
    body = <Empty>{t(`matchMissing_${loaded.missing}`, { id: own })}</Empty>;
  else if (!loaded.rows.length)
    body = <Empty>{t(withClosed ? "noIssuesAtAll" : "noIssues")}</Empty>;
  else
    body = (
      <>
        <Issues
          data={data}
          classic={issueListStyle(config) === "classic"}
          rows={loaded.rows.map((row) => ({ ...row, project: issue.project }))}
          extra={
            showsLabels
              ? (row) => (
                  <span
                    className={styles.shared}
                    title={t("sharedLabels", {
                      names: (row.shared ?? [])
                        .map((id) => labelOf(id)?.name ?? id)
                        .join(", "),
                    })}
                  >
                    {(row.shared ?? []).map((id) => (
                      <span
                        key={id}
                        className="dot"
                        style={{ background: labelOf(id)?.color }}
                      />
                    ))}
                  </span>
                )
              : undefined
          }
        />
        {loaded.total > loaded.rows.length && (
          <p className={styles.legend}>
            {t("listOf", { shown: loaded.rows.length, total: loaded.total })}
          </p>
        )}
      </>
    );

  return (
    <div className={`${styles.stack} ${styles.issueList}`}>
      {header}
      {body}
    </div>
  );
}

function Kpi({
  issue,
  metric,
  preset,
}: {
  issue: IssueDetail;
  metric: NonNullable<IssueWidgetConfig["metric"]>;
  preset?: number;
}) {
  const t = useTranslations("issueWidgets");
  const value = useLoaded(
    `${issue.id}:${issue.updated}:${metric}`,
    () => loadIssueWidgetNumber(issue.id, metric),
    preset,
  );
  return (
    <p className={styles.figure}>
      <b>{value ?? "–"}</b>
      <span>{t(`metric_${metric}`)}</span>
    </p>
  );
}
