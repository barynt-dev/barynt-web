"use client";

import { Icon } from "@iconify/react";
import { useFormatter, useTranslations } from "next-intl";
import { Fragment } from "react";
import { Avatar } from "@/components/ui/atoms/Avatar/Avatar";
import { Badge } from "@/components/ui/atoms/Badge/Badge";
import type { IssueComposerData } from "@/features/issues/types";
import {
  ISSUE_META_FIELDS,
  type IssueMetaField,
} from "@/features/issues/widgets/model/issue-layout";
import { actorDisplayName } from "@/lib/audit/actions";
import { usePreferences } from "@/lib/preferences/PreferencesContext";
import { fullName } from "@/lib/utils/string";
import { useTimeAgo } from "@/lib/utils/useTimeAgo";
import type { Issue, IssueDetail } from "@/types";
import styles from "../issueDetail.module.scss";
import type { IssueDetailLayout } from "../types";
import { RelationCard } from "./IssueRelations";

interface IssueMetaProps {
  /** With its `activity` (an `IssueDetail`) the widget can name who changed
   *  it last. */
  issue: Issue & Partial<Pick<IssueDetail, "activity">>;
  data: IssueComposerData;
  layout: IssueDetailLayout;
  /** As a card like the sub-issues', under this name. */
  card?: { name: string };
  /** Just this one value, as a widget of its own on a custom layout. */
  only?: IssueMetaField;
}

/** Labeled row: name on the left, value on the right. */
function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className={styles.row}>
      <span className={styles.rowLabel}>{label}</span>
      <div className={styles.rowValue}>{children}</div>
    </div>
  );
}

/**
 * The issue's origin and timestamps. Display only — the project and
 * reporter are fixed, and the server writes the timestamps.
 *
 * In the main column, this block therefore gets its own section header and
 * sits at the bottom, after everything you can actually interact with. In
 * the attributes sidebar it closes things out without a heading — the
 * divider above it already separates it.
 */
export function IssueMeta({ issue, data, layout, card, only }: IssueMetaProps) {
  const { members, projects } = data;
  const t = useTranslations();
  const format = useFormatter();
  const timeAgo = useTimeAgo();
  const { dateFormat } = usePreferences();

  const project = projects.find((p) => p.id === issue.project);
  const reporter = members.find((m) => m.id === issue.reporter) ?? null;

  // Who changed it last: the newest change in its history. A comment is not
  // a change of the issue, same as for the time above, and neither is its
  // creation — there is no "updated by" before someone really updated it.
  const changedBy = issue.activity?.find(
    (entry) =>
      !entry.action.startsWith("issue.comment.") &&
      entry.action !== "issue.created",
  );
  const changedByName = changedBy ? actorDisplayName(changedBy.actorLabel) : "";

  // Keyed, so a layout can show each as a widget of its own.
  const each: Record<IssueMetaField, React.ReactNode> = {
    project: (
      <Row label={t("fields.project")}>
        <span className={styles.value}>
          {/* Its logo, else its initials in its colour — as in the path
              above the title, and as the creator shows their avatar. */}
          {project ? (
            <Avatar
              avatar={{
                name: project.name,
                color: project.color,
                image: project.avatarUrl ?? undefined,
              }}
              size={20}
            />
          ) : null}
          <span className={styles.valueText} title={project?.name}>
            {project?.name ?? "—"}
          </span>
        </span>
      </Row>
    ),
    creator: (
      <Row label={t("fields.creator")}>
        <span className={styles.value}>
          <Avatar avatar={reporter} size={20} placeholder />
          {/* Cut short in a narrow column: the whole name on hover. */}
          <span
            className={styles.valueText}
            title={reporter ? fullName(reporter) : undefined}
          >
            {reporter ? fullName(reporter) : "—"}
          </span>
          {issue.source !== "APP" && (
            <Badge
              className={styles.sourceBadge}
              title={t("fields.createdVia", { source: issue.source })}
            >
              {issue.source}
            </Badge>
          )}
        </span>
      </Row>
    ),
    created: (
      <Row label={t("fields.created")}>
        <span
          className={`${styles.value} ${styles.valueMuted}`}
          title={format.dateTime(issue.created, {
            dateStyle: "long",
            timeStyle: "short",
          })}
          suppressHydrationWarning
        >
          {format.dateTime(
            issue.created,
            dateFormat === "absolute"
              ? { dateStyle: "long", timeStyle: "short" }
              : { day: "numeric", month: "long", year: "numeric" },
          )}
        </span>
      </Row>
    ),
    updated: (
      <Row label={t("fields.updated")}>
        <span
          className={`${styles.value} ${styles.valueMuted}`}
          title={format.dateTime(issue.updated, {
            dateStyle: "long",
            timeStyle: "short",
          })}
          suppressHydrationWarning
        >
          {dateFormat === "absolute"
            ? format.dateTime(issue.updated, {
                dateStyle: "long",
                timeStyle: "short",
              })
            : timeAgo(issue.updated)}
        </span>
      </Row>
    ),
    updatedBy: (
      <Row label={t("fields.updatedBy")}>
        {changedBy ? (
          <span className={styles.value}>
            <Avatar
              avatar={
                changedBy.actorColor
                  ? {
                      name: changedByName,
                      color: changedBy.actorColor,
                      image: changedBy.actorAvatarUrl ?? undefined,
                    }
                  : null
              }
              shape="circle"
              size={20}
              placeholder
              placeholderLabel={changedByName}
            />
            <span className={styles.valueText} title={changedByName}>
              {changedByName}
            </span>
          </span>
        ) : (
          // Nobody changed it yet: a widget of its own shows this only while
          // arranging, the layout hides it otherwise.
          <span
            className={`${styles.value} ${styles.valueMuted}`}
            data-widget-empty
          >
            {t("fields.updatedByNone")}
          </span>
        )}
      </Row>
    ),
  };
  if (only) return each[only];
  const rows = (
    <>
      {ISSUE_META_FIELDS.filter(
        (field) => field !== "updatedBy" || changedBy,
      ).map((field) => (
        <Fragment key={field}>{each[field]}</Fragment>
      ))}
    </>
  );

  if (card)
    return (
      <RelationCard
        tone="details"
        icon="lucide:info"
        title={card.name}
        summary={project ? `${project.prefix}-${issue.key}` : ""}
      >
        <div className={styles.metaCardRows}>{rows}</div>
      </RelationCard>
    );

  if (layout === "aside") return rows;

  return (
    <section className={styles.section}>
      <header className={styles.sectionHead}>
        <Icon icon="lucide:info" width={15} aria-hidden="true" />
        <h3 className={styles.sectionTitle}>{t("fields.details")}</h3>
      </header>
      <div className={styles.rowGrid}>{rows}</div>
    </section>
  );
}
