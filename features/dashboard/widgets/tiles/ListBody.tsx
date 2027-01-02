"use client";

import { Icon } from "@iconify/react";
import { useFormatter, useTimeZone, useTranslations } from "next-intl";
import type { CSSProperties } from "react";
import { Avatar } from "@/components/ui/atoms/Avatar/Avatar";
import { ActivityFeed } from "@/features/audit/components/ActivityFeed/ActivityFeed";
import type {
  AttentionReason,
  DashboardIssue,
  WidgetData,
} from "@/features/dashboard/widgets/types";
import { shownElements } from "@/features/dashboard/widgets/widgets";
import { todayAsDueDate } from "@/features/issues/fields/due-date";
import { PriorityIcon } from "@/features/issues/fields/IssueIcons/IssueIcons";
import { Link } from "@/i18n/navigation";
import { useTimeAgo } from "@/lib/utils/useTimeAgo";
import { NoteBody } from "./NoteBody";
import type { BodyProps } from "./shared";
import styles from "./widget.module.scss";

type Data = Extract<
  WidgetData,
  { type: "attention" | "issues" | "about" | "activity" | "note" }
>;

const REASON_TONE: Record<AttentionReason, "red" | "amber" | undefined> = {
  overdue: "red",
  unassigned: "amber",
  urgent: "red",
  stale: undefined,
};

/** Lists of issues, the about card, the activity feed and the note. */
export function ListBody(props: BodyProps & { data: Data }) {
  const { data } = props;
  switch (data.type) {
    case "attention":
    case "issues":
      return <Issues {...props} data={data} />;
    case "about":
      return <About data={data} />;
    case "activity":
      return <Activity {...props} data={data} />;
    case "note":
      return <NoteBody widget={props.widget} initial={data.pages} />;
  }
}

function Issues({
  widget,
  data,
  issueLink,
  activeElement,
}: BodyProps & { data: Extract<Data, { type: "attention" | "issues" }> }) {
  const t = useTranslations("widgets");
  const timeAgo = useTimeAgo();
  const format = useFormatter();
  // The account's day, the same on server and client (BARY-322).
  const today = todayAsDueDate(new Date(), useTimeZone());
  const attention = data.type === "attention";

  if (data.issues.length === 0) {
    return (
      <div className={styles.empty}>
        {attention ? (
          <span>
            <Icon icon="lucide:circle-check" width={22} />
            <br />
            {/* "For me" (the default since BARY-346) empty doesn't mean
                nothing is stuck for the team (BARY-352). */}
            {widget.config.audience === "all"
              ? t("attentionEmpty")
              : t("attentionEmptyMine")}
          </span>
        ) : (
          t("empty")
        )}
      </div>
    );
  }

  const day = (ms: number) =>
    format.dateTime(new Date(ms), {
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    });
  // The list's columns are its elements, in their order (BARY-170); the
  // attention list keeps its reason pill.
  const elements = attention ? [] : shownElements(widget);
  const rows = elements.find((e) => e.kind === "rows")?.value;
  const columns = elements.flatMap((e) =>
    e.kind.startsWith("col_") ? [e.kind] : [],
  );
  const href = data.href ?? null;
  const linkEl = elements.find((e) => e.kind === "link");
  // Cut short: a way to the rest, the same list the header opens (BARY-345).
  const shown = rows ? Math.min(rows, data.issues.length) : data.issues.length;
  const cutShort = data.total > shown;
  const relativeDue =
    elements.find((e) => e.kind === "col_dueDate")?.style === "relative";
  /** "heute", "in 3 T.", "vor 2 T." */
  const dueFromNow = (ms: number) => {
    const days = Math.round((ms - today) / 86_400_000);
    return days >= 0 ? t("dueIn", { days }) : t("dueAgo", { days: -days });
  };
  const column = (kind: string, issue: DashboardIssue) => {
    switch (kind) {
      case "col_status":
        return (
          <span key={kind} className={styles.pill}>
            {issue.statusName}
          </span>
        );
      case "col_assignee":
        return issue.assignee ? (
          <Avatar key={kind} avatar={issue.assignee} size={18} />
        ) : (
          <span key={kind} className={styles.noAvatar} />
        );
      case "col_priority":
        return <PriorityIcon key={kind} priority={issue.priority} size={13} />;
      case "col_dueDate":
        return (
          <span key={kind} className={styles.pill}>
            {issue.dueDate
              ? relativeDue
                ? dueFromNow(issue.dueDate)
                : day(issue.dueDate)
              : "—"}
          </span>
        );
      case "col_updated":
        return (
          <span key={kind} className={styles.pill}>
            {timeAgo(issue.updated)}
          </span>
        );
      case "col_labels":
        return issue.labels?.length ? (
          <span key={kind} className={styles.labelDots}>
            {issue.labels.slice(0, 3).map((label) => (
              <i
                key={label.name}
                title={label.name}
                style={{ background: label.color }}
              />
            ))}
          </span>
        ) : null;
      case "col_storyPoints":
        return issue.storyPoints != null ? (
          <span key={kind} className={styles.pill}>
            {issue.storyPoints} SP
          </span>
        ) : null;
      default:
        return null;
    }
  };
  const overdueDays = (issue: DashboardIssue) =>
    issue.dueDate
      ? Math.max(1, Math.round((today - issue.dueDate) / 86_400_000))
      : 0;

  return (
    <>
      {/* Small: just how many. */}
      <div className={`${styles.kpi} ${styles.onlyS}`}>
        <div>
          <div className={styles.big}>{data.total}</div>
          <div className={styles.sub}>
            {t("issuesCount", { count: data.total })}
          </div>
        </div>
      </div>
      <div className={`${styles.rows} ${styles.noS}`}>
        {(rows ? data.issues.slice(0, rows) : data.issues).map((issue) => (
          <Link
            key={issue.id}
            {...issueLink(issue.ref)}
            className={styles.issue}
            title={`${issue.ref} · ${issue.title} · ${issue.statusName}`}
          >
            <span
              className={styles.dot}
              style={{ "--c": issue.statusColor } as CSSProperties}
            />
            <span className={styles.issueTitle}>
              <span className={styles.ref}>{issue.ref}</span>
              {issue.title}
            </span>
            <span className={styles.issueCols}>
              {attention && issue.reason ? (
                <span
                  className={styles.pill}
                  data-tone={REASON_TONE[issue.reason]}
                >
                  {issue.reason === "overdue"
                    ? t("overdueBy", { days: overdueDays(issue) })
                    : t(`reason_${issue.reason}`)}
                </span>
              ) : (
                columns.map((kind) => column(kind, issue))
              )}
            </span>
          </Link>
        ))}
      </div>
      {href && (linkEl || cutShort) && (
        <Link
          href={href}
          className={`${styles.elLink} ${styles.noS}`}
          data-active={(linkEl && activeElement === linkEl.id) || undefined}
        >
          {linkEl
            ? linkEl.label?.trim() || t("openAsList")
            : t("showAllCount", { count: data.total })}
          <Icon icon="lucide:arrow-right" width={13} />
        </Link>
      )}
    </>
  );
}

function About({ data }: { data: Extract<Data, { type: "about" }> }) {
  const t = useTranslations("widgets");
  const format = useFormatter();
  const about = data.about;
  if (!about) return null;

  const since = t("since", {
    date: format.dateTime(new Date(about.createdAt), {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }),
  });
  const compactDate = format.dateTime(new Date(about.createdAt), {
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  });
  const facts: {
    key: "members" | "openIssues" | "teams" | "projects";
    value: number;
    icon: string;
  }[] = [
    { key: "members", value: about.memberCount, icon: "lucide:users" },
    { key: "openIssues", value: about.open, icon: "lucide:circle-dot" },
    about.projects === null
      ? { key: "teams", value: about.teams, icon: "lucide:users-round" }
      : { key: "projects", value: about.projects, icon: "lucide:folders" },
  ];
  const { done, inProgress, total } = about.progress;
  const pct = (n: number) => (total ? (n / total) * 100 : 0);
  const shown = about.members.slice(0, 7);
  const rest = about.memberCount - shown.length;

  return (
    <div className={styles.aboutBox}>
      {/* Who: avatar, name, what it is. */}
      <div className={styles.aboutHero}>
        <Avatar
          avatar={{
            name: about.name,
            color: about.color,
            ...(about.avatarUrl ? { image: about.avatarUrl } : {}),
          }}
          size={52}
          shape="square"
        />
        <div className={styles.aboutTitle}>
          <b title={about.name}>{about.name}</b>
          <span>
            {about.prefix && (
              <span className={styles.prefix} title={about.prefix}>
                {about.prefix}
              </span>
            )}
            <span className={styles.since} title={since}>
              <span>{since}</span>
              <span>{t("since", { date: compactDate })}</span>
              <span>{compactDate}</span>
            </span>
          </span>
        </div>
        {about.editHref && (
          <Link
            href={about.editHref}
            className={styles.aboutEdit}
            aria-label={t("editAbout")}
            title={t("editAbout")}
          >
            <Icon icon="lucide:pencil" width={14} />
          </Link>
        )}
      </div>

      {/* What it's for — or, for whoever may edit, the way to say so. */}
      <div className={styles.aboutText}>
        {about.desc.trim() ? (
          <div className={styles.aboutCopy}>
            <p className={styles.aboutDesc} title={about.desc}>
              {about.desc}
            </p>
          </div>
        ) : about.editHref ? (
          <Link href={about.editHref} className={styles.aboutAdd}>
            <Icon icon="lucide:plus" width={13} />
            {t("addDesc")}
          </Link>
        ) : (
          <div className={styles.aboutCopy}>
            <p className={styles.aboutDesc} data-empty>
              {t("noDesc")}
            </p>
          </div>
        )}
        {about.links.length > 0 && (
          <div className={styles.aboutLinks}>
            {about.links.map((link) => (
              <a key={link.id} href={link.url} target="_blank" rel="noreferrer">
                <Icon icon="lucide:external-link" width={11} />
                <span title={link.label}>{link.label}</span>
              </a>
            ))}
          </div>
        )}
      </div>

      {/* How big: the numbers, and (extra large) how far it's come. */}
      <div className={styles.aboutSide}>
        <div className={styles.aboutFacts}>
          {facts.map((fact) => (
            <div key={fact.key}>
              <Icon icon={fact.icon} width={16} />
              <b>{fact.value}</b>
              <small>{t(fact.key)}</small>
            </div>
          ))}
        </div>
        <div className={styles.aboutProgress}>
          <div className={styles.aboutProgressHead}>
            <span>{t("progressLabel")}</span>
            <b>{Math.round(pct(done))} %</b>
          </div>
          <div className={styles.aboutBar}>
            <i data-part="done" style={{ width: `${pct(done)}%` }} />
            <i data-part="started" style={{ width: `${pct(inProgress)}%` }} />
          </div>
          <div className={styles.legend}>
            <span>
              <i data-part="done" />
              {t("doneSeries")} <b>{done}</b>
            </span>
            <span>
              <i data-part="started" />
              {t("inProgress")} <b>{inProgress}</b>
            </span>
            <span>
              <i data-part="open" />
              {t("openPart")} <b>{total - done - inProgress}</b>
            </span>
          </div>
        </div>
      </div>

      {/* Who's in. */}
      <div className={styles.aboutPeople}>
        <span className={styles.aboutStack}>
          {shown.map((user) => (
            <Avatar key={user.id} avatar={user} size={30} />
          ))}
          {rest > 0 && <span className={styles.more2}>+{rest}</span>}
        </span>
        <span className={styles.aboutPeopleText}>
          {t("memberCount", { count: about.memberCount })}
        </span>
      </div>
    </div>
  );
}

function Activity({
  data,
  workspaceSlug,
}: BodyProps & { data: Extract<Data, { type: "activity" }> }) {
  const t = useTranslations("widgets");
  if (data.entries.length === 0) {
    return <div className={styles.empty}>{t("noActivity")}</div>;
  }
  return (
    <div className={styles.feed}>
      <ActivityFeed entries={data.entries} workspaceSlug={workspaceSlug} />
    </div>
  );
}
