"use client";

import { Icon } from "@iconify/react";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Avatar } from "@/components/ui/atoms/Avatar/Avatar";
import { setIssueParent } from "@/features/issues/actions";
import { StatusIcon } from "@/features/issues/components/IssueIcons/IssueIcons";
import { useIssueOpen } from "@/features/issues/issue-links";
import {
  type IssueListRow,
  loadIssueWidgetList,
  loadIssueWidgetNumber,
} from "@/features/issues/issue-widget-actions";
import {
  ISSUE_BLOCKER_VIEWS,
  type IssueAddedField,
  type IssueBannerWarning,
  type IssueBlockerView,
  type IssueWidgetConfig,
  issueAddedKind,
  issueListStyle,
} from "@/features/issues/issue-widgets";
import type { IssueComposerData } from "@/features/issues/types";
import { Link } from "@/i18n/navigation";
import { isClosedCategory } from "@/lib/status-category";
import { useUI } from "@/lib/ui-store";
import { fullName } from "@/lib/utils/string";
import type { IssueDetail, LinkedIssue } from "@/types";
import { useCardCollapse } from "../useCardCollapse";
import styles from "./issueExtraWidget.module.scss";

interface Props {
  field: IssueAddedField;
  config: IssueWidgetConfig | undefined;
  issue: IssueDetail;
  data: IssueComposerData;
  /** Brings the issue up to date after the widget changed it. */
  onRefresh?: () => void | Promise<void>;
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
  preview,
}: Props) {
  const kind = issueAddedKind(field);
  switch (kind) {
    case "progress":
      return <Progress issue={issue} data={data} />;
    case "countdown":
      return <Countdown issue={issue} data={data} />;
    case "statusTime":
      return <StatusTime issue={issue} data={data} />;
    case "blockers":
      return (
        <Blockers
          issue={issue}
          data={data}
          view={ISSUE_BLOCKER_VIEWS.find((view) => view === config?.view)}
          warn={config?.warn}
          classic={issueListStyle(config) === "classic"}
        />
      );
    case "parent":
      return (
        <Parent
          issue={issue}
          data={data}
          view={ISSUE_BLOCKER_VIEWS.find((view) => view === config?.view)}
          classic={issueListStyle(config) === "classic"}
          onRefresh={onRefresh}
        />
      );
    case "people":
      return <People issue={issue} data={data} />;
    case "family":
      return <Family issue={issue} data={data} />;
    case "note":
      return <Note text={config?.text} />;
    case "links":
      return <Links links={config?.links} />;
    case "embed":
      return <Embed config={config} />;
    case "issues":
      return (
        <IssueList
          issue={issue}
          data={data}
          source={config?.source ?? "labels"}
          preset={preview?.list}
        />
      );
    case "kpi":
      return (
        <Kpi
          issue={issue}
          metric={config?.metric ?? "open"}
          preset={preview?.number}
        />
      );
  }
}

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

/** A bar split into shares; the legend beside it says what each one is. */
function Bar({
  parts,
}: {
  parts: { key: string; share: number; color: string }[];
}) {
  return (
    <div className={styles.bar} aria-hidden="true">
      {parts.map(({ key, share, color }) => (
        <span key={key} style={{ flexGrow: share, background: color }} />
      ))}
    </div>
  );
}

type IssueRow = IssueListRow & { project: string };

/** One row per issue, drawn like the sub-issues': status, identifier, title
 *  and assignee. The blocker card names the status in words instead. */
function Issues({
  rows,
  data,
  current,
  named,
  classic,
}: {
  rows: IssueRow[];
  data: IssueComposerData;
  current?: string;
  /** The status by name at the end, instead of icon and assignee. */
  named?: boolean;
  /** One framed list, instead of a row of its own for each. */
  classic?: boolean;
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

function Progress({ issue, data }: IssueProps) {
  const t = useTranslations("issueWidgets");
  const total = issue.children.length;
  if (!total) return <Empty>{t("noSubIssues")}</Empty>;
  const categories = issue.children.map(
    (child) => statusOf(data, child.status)?.category,
  );
  const done = categories.filter(isClosedCategory).length;
  const started = categories.filter((c) => c === "started").length;
  const open = total - done - started;
  return (
    <div className={styles.stack}>
      <p className={styles.figure}>
        <b>
          {done}/{total}
        </b>
        <span>{t("subIssuesDone")}</span>
      </p>
      <Bar
        parts={[
          { key: "done", share: done, color: "var(--green)" },
          { key: "started", share: started, color: "var(--amber)" },
          { key: "open", share: open, color: "var(--outline-variant)" },
        ]}
      />
      <p className={styles.legend}>
        {t("progressLegend", { done, started, open })}
      </p>
    </div>
  );
}

function Countdown({ issue, data }: IssueProps) {
  const t = useTranslations("issueWidgets");
  const format = useFormatter();
  if (issue.dueDate === null) return <Empty>{t("noDueDate")}</Empty>;
  const now = new Date();
  // Due dates are stored as midnight UTC of their day.
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((issue.dueDate - today) / DAY);
  const closed = isClosed(data, issue.status);
  const span = Math.max(1, issue.dueDate - issue.created);
  const passed = Math.min(1, Math.max(0, (Date.now() - issue.created) / span));
  const late = days < 0 && !closed;
  return (
    <div
      className={styles.stack}
      data-late={late || undefined}
      suppressHydrationWarning
    >
      <p className={styles.figure}>
        <b suppressHydrationWarning>{Math.abs(days)}</b>
        <span suppressHydrationWarning>
          {t(days < 0 ? "daysOver" : "daysLeft", { count: Math.abs(days) })}
          {" · "}
          {format.dateTime(issue.dueDate, {
            day: "numeric",
            month: "short",
            timeZone: "UTC",
          })}
        </span>
      </p>
      <Bar
        parts={[
          {
            key: "passed",
            share: passed,
            color: late ? "var(--red)" : "var(--primary)",
          },
          { key: "left", share: 1 - passed, color: "var(--outline-variant)" },
        ]}
      />
    </div>
  );
}

function StatusTime({ issue, data }: IssueProps) {
  const t = useTranslations("issueWidgets");
  const events = issue.statusEvents;
  if (!events.length) return <Empty>{t("noHistory")}</Empty>;
  const now = Date.now();
  const spent = new Map<string, number>();
  events.forEach((event, index) => {
    // Once done, the clock stops: that time isn't spent working.
    const until =
      events[index + 1]?.at ?? (isClosed(data, event.status) ? event.at : now);
    spent.set(event.status, (spent.get(event.status) ?? 0) + until - event.at);
  });
  const parts = [...spent].filter(([, time]) => time > 0);
  const total = parts.reduce((sum, [, time]) => sum + time, 0);
  const duration = (time: number) =>
    time >= DAY
      ? t("days", { count: Math.round(time / DAY) })
      : t("hours", { count: Math.max(1, Math.round(time / 3_600_000)) });
  if (!total) return <Empty>{t("noHistory")}</Empty>;
  return (
    <div className={styles.stack}>
      <p className={styles.figure}>
        <b suppressHydrationWarning>{duration(total)}</b>
        <span>{t("inTotal")}</span>
      </p>
      <Bar
        parts={parts.map(([status, time]) => ({
          key: status,
          share: time / total,
          color: statusOf(data, status)?.color ?? "var(--outline)",
        }))}
      />
      <ul className={styles.keys}>
        {parts.map(([status, time]) => (
          <li key={status}>
            <span
              className="dot"
              style={{ background: statusOf(data, status)?.color }}
            />
            {statusOf(data, status)?.name ?? status}
            <b suppressHydrationWarning>{duration(time)}</b>
          </li>
        ))}
      </ul>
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

function People({ issue, data }: IssueProps) {
  const t = useTranslations("issueWidgets");
  const comments = new Map<string, number>();
  for (const { author } of issue.comments)
    comments.set(author, (comments.get(author) ?? 0) + 1);
  const ids = new Set(
    [issue.assignee, issue.reporter, ...comments.keys()].filter(
      (id): id is string => !!id,
    ),
  );
  const people = [...ids].flatMap((id) => {
    const person = data.members.find((member) => member.id === id);
    return person ? [person] : [];
  });
  if (!people.length) return <Empty>{t("noPeople")}</Empty>;
  return (
    <ul className={styles.rows}>
      {people.map((person) => {
        const count = comments.get(person.id);
        const roles = [
          person.id === issue.assignee && t("roleAssignee"),
          person.id === issue.reporter && t("roleReporter"),
          count && t("roleComments", { count }),
        ].filter(Boolean);
        return (
          <li key={person.id} className={styles.person}>
            <Avatar avatar={person} size={24} />
            <span className={styles.name}>{fullName(person)}</span>
            <span className={styles.meta}>{roles.join(" · ")}</span>
          </li>
        );
      })}
    </ul>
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

function Note({ text }: { text: string | undefined }) {
  const t = useTranslations("issueWidgets");
  if (!text?.trim()) return <Empty>{t("setUp")}</Empty>;
  return <p className={styles.note}>{text}</p>;
}

function Links({ links }: { links: IssueWidgetConfig["links"] }) {
  const t = useTranslations("issueWidgets");
  if (!links?.length) return <Empty>{t("setUp")}</Empty>;
  return (
    <ul className={styles.links}>
      {links.map((link, index) => (
        // Two links may well share an address.
        // biome-ignore lint/suspicious/noArrayIndexKey: a static list
        <li key={index}>
          <a href={link.url} target="_blank" rel="noopener noreferrer">
            <span>{link.label || new URL(link.url).hostname}</span>
            <Icon icon="lucide:external-link" width={13} aria-hidden="true" />
          </a>
        </li>
      ))}
    </ul>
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

function IssueList({
  issue,
  data,
  source,
  preset,
}: IssueProps & {
  source: NonNullable<IssueWidgetConfig["source"]>;
  preset?: { rows: IssueListRow[]; total: number };
}) {
  const t = useTranslations("issueWidgets");
  const loaded = useLoaded(
    `${issue.id}:${issue.updated}:${source}`,
    () => loadIssueWidgetList(issue.id, source),
    preset,
  );
  if (loaded === undefined)
    return <p className={styles.empty}>{t("loading")}</p>;
  if (loaded === null) return <Empty>{t("loadError")}</Empty>;
  if (!loaded.rows.length) return <Empty>{t("noIssues")}</Empty>;
  return (
    <div className={styles.stack}>
      <p className={styles.legend}>
        {t(`source_${source}`)} · {loaded.total}
      </p>
      <Issues
        data={data}
        rows={loaded.rows.map((row) => ({ ...row, project: issue.project }))}
      />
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
