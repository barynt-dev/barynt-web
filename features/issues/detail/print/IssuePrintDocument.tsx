"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { RichText } from "@/components/ui/atoms/RichText/RichText";
import {
  auditActionMeta,
  TargetLabel,
} from "@/features/audit/components/AuditLog/AuditLog";
import { mergeActivity } from "@/features/issues/activity/activity";
import { dueDateFormat } from "@/features/issues/fields/due-date";
import {
  ESTIMATE_UNIT_MESSAGE_KEY,
  formatEstimateValue,
  hoursToEstimate,
} from "@/features/issues/fields/estimate";
import { issuePath } from "@/features/issues/navigation/issue-links";
import type { IssueComposerData } from "@/features/issues/types";
import { visibleDetailFields } from "@/features/projects/detail-fields";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { actorDisplayName } from "@/lib/audit/actions";
import { isEmptyDoc } from "@/lib/richtext/doc";
import { isClosedCategory } from "@/lib/status-category";
import { fullName } from "@/lib/utils/string";
import type { Comment, IssueDetail, IssueRelationRef } from "@/types";
import styles from "./issuePrint.module.scss";
import { cssString, type PrintOptions } from "./print-options";

interface Props {
  issue: IssueDetail;
  data: IssueComposerData;
  options: PrintOptions;
  /** Drawn on screen, in the print preview: not the copy the print takes,
   *  and without the page margins' rules. */
  preview?: boolean;
}

/**
 * The issue as a document, the way Jira or Linear print one: a heading with
 * workspace, project and key, every property in a table, then the
 * description, the sub-issues, relations and attachments, every comment
 * with its replies, and the history from the first change on — whatever the
 * layout shows or folds on screen. Fields the project switched off stay
 * out, and so do the parts switched off in the print preview.
 *
 * Every page carries the key and title at the top (from the second page
 * on), and who printed it when, with the page number, at the bottom — set
 * as page margins below, since their text depends on the issue. Drawn
 * while printing (`IssuePrint`) and in the preview (`IssuePrintPreview`).
 */
export function IssuePrintDocument({
  issue,
  data,
  options,
  preview = false,
}: Props) {
  const t = useTranslations();
  const tp = useTranslations("issuePrint");
  const format = useFormatter();
  const locale = useLocale() as Locale;

  const project = data.projects.find((p) => p.id === issue.project);
  const prefixOf = (projectId: string) =>
    data.projects.find((p) => p.id === projectId)?.prefix ?? "";
  const ref = `${prefixOf(issue.project)}-${issue.key}`;
  const visible = visibleDetailFields(project?.hiddenDetailFields ?? []);

  const none = <span className={styles.none}>{tp("none")}</span>;
  const person = (id: string | null) => {
    if (!id) return null;
    const member = data.members.find((m) => m.id === id);
    return member ? fullName(member) : tp("unknownPerson");
  };
  const statusOf = (id: string) => data.statuses.find((s) => s.id === id);
  const statusName = (id: string) => statusOf(id)?.name ?? id;
  const date = (ms: number) =>
    format.dateTime(new Date(ms), { dateStyle: "medium" });
  const dateTime = (value: number | Date) =>
    format.dateTime(new Date(value), {
      dateStyle: "medium",
      timeStyle: "short",
    });
  const linkTo = (path: string) =>
    new URL(
      getPathname({ href: path, locale }),
      window.location.origin,
    ).toString();
  const issueLink = (projectId: string, key: number) =>
    linkTo(issuePath(data.workspaceId, `${prefixOf(projectId)}-${key}`));
  const show = options.sections;
  // With the time zone: a printout is read where and when nobody knows.
  const printedAt = format.dateTime(new Date(), {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  });
  // The page head has one line: a long title is cut short there.
  const runningTitle =
    issue.title.length > 80
      ? `${issue.title.slice(0, 79).trimEnd()}…`
      : issue.title;
  const printedBy = tp("printedBy", {
    date: printedAt,
    name: fullName(data.me),
  });

  const priority = data.priorities.find((p) => p.id === issue.priority);
  const type = data.issueTypes.find((each) => each.id === issue.type);
  const labels = issue.labels.flatMap((id) => {
    const label = data.labels.find((each) => each.id === id);
    return label ? [label] : [];
  });
  const estimate =
    issue.estimateHours != null && issue.estimateUnit
      ? `${formatEstimateValue(
          hoursToEstimate(issue.estimateHours, issue.estimateUnit),
        )} ${t(ESTIMATE_UNIT_MESSAGE_KEY[issue.estimateUnit])}`
      : null;
  const watchers = (issue.watchers ?? []).flatMap((id) => {
    const name = person(id);
    return name ? [name] : [];
  });

  /** Property rows: what the project shows, empty ones as "—". */
  const properties: [string, ReactNode][] = [
    ...(visible.has("status")
      ? [[t("fields.status"), statusName(issue.status)] as [string, ReactNode]]
      : []),
    ...(visible.has("priority")
      ? [[t("fields.priority"), priority?.name ?? none] as [string, ReactNode]]
      : []),
    ...(visible.has("type")
      ? [[t("fields.type"), type?.name ?? none] as [string, ReactNode]]
      : []),
    ...(visible.has("assignee")
      ? [
          [t("fields.assignee"), person(issue.assignee) ?? none] as [
            string,
            ReactNode,
          ],
        ]
      : []),
    [t("fields.creator"), person(issue.reporter) ?? none],
    [t("fields.created"), dateTime(issue.created)],
    [t("fields.updated"), dateTime(issue.updated)],
    ...(visible.has("dueDate")
      ? [
          [
            t("fields.dueDate"),
            issue.dueDate
              ? format.dateTime(
                  issue.dueDate,
                  dueDateFormat({ dateStyle: "medium" }),
                )
              : none,
          ] as [string, ReactNode],
        ]
      : []),
    ...(visible.has("storyPoints")
      ? [
          [t("fields.storyPoints"), issue.storyPoints ?? none] as [
            string,
            ReactNode,
          ],
        ]
      : []),
    ...(visible.has("estimateHours")
      ? [[t("fields.estimateHours"), estimate ?? none] as [string, ReactNode]]
      : []),
    ...(visible.has("labels")
      ? [
          [
            t("fields.labels"),
            labels.length ? (
              <span key="labels" className={styles.labels}>
                {labels.map((label) => (
                  <span
                    key={label.id}
                    className={styles.label}
                    style={{ "--label": label.color } as React.CSSProperties}
                  >
                    {label.name}
                  </span>
                ))}
              </span>
            ) : (
              none
            ),
          ] as [string, ReactNode],
        ]
      : []),
    ...(visible.has("relations")
      ? [
          [
            t("relations.parent"),
            issue.parent ? (
              <>
                <span className={styles.ref}>
                  {prefixOf(issue.parent.project)}-{issue.parent.key}
                </span>{" "}
                {issue.parent.title}
              </>
            ) : (
              none
            ),
          ] as [string, ReactNode],
        ]
      : []),
    [
      t("issueWidgets.name_watchers"),
      watchers.length ? watchers.join(", ") : none,
    ],
    [t("fields.project"), project?.name ?? none],
  ];

  const relationKind = (relation: IssueRelationRef) =>
    relation.type === "BLOCKS"
      ? t(
          relation.direction === "outgoing"
            ? "relations.blocks"
            : "relations.blockedBy",
        )
      : relation.type === "DUPLICATES"
        ? t(
            relation.direction === "outgoing"
              ? "relations.duplicateOf"
              : "relations.duplicatedBy",
          )
        : t("relations.relatesTo");

  const doneChildren = issue.children.filter((child) =>
    isClosedCategory(statusOf(child.status)?.category),
  ).length;

  // Threads: top-level comments, oldest first, each with its replies.
  const repliesOf = (id: string) =>
    issue.comments.filter((comment) => comment.parentId === id);
  const threads = issue.comments.filter(
    (comment) =>
      !comment.parentId ||
      !issue.comments.some((other) => other.id === comment.parentId),
  );
  const renderComment = (comment: Comment, depth: number): ReactNode => (
    <li
      key={comment.id}
      className={styles.comment}
      data-reply={depth > 0 || undefined}
    >
      <div className={styles.commentBody}>
        <div className={styles.commentHead}>
          <strong>{person(comment.author) ?? tp("unknownPerson")}</strong>
          <span>{dateTime(comment.time)}</span>
          {comment.updated && <span>({tp("edited")})</span>}
          {comment.source !== "APP" && (
            <span className={styles.badge}>{comment.source}</span>
          )}
        </div>
        <RichText value={comment.body} className={styles.richText} />
        {comment.reactions.length > 0 && (
          <p className={styles.reactions}>
            {comment.reactions.map((reaction) => (
              <span key={reaction.emoji}>
                {reaction.emoji} {reaction.count}
              </span>
            ))}
          </p>
        )}
      </div>
      {repliesOf(comment.id).length > 0 && (
        <ol className={styles.replies}>
          {repliesOf(comment.id).map((reply) =>
            renderComment(reply, depth + 1),
          )}
        </ol>
      )}
    </li>
  );

  // The history reads top to bottom, as it happened.
  const history = [...mergeActivity(issue.activity)].sort(
    (a, b) => a.entry.createdAt.getTime() - b.entry.createdAt.getTime(),
  );

  const attachments =
    show.attachments && visible.has("attachments") ? issue.attachments : [];
  const size = (bytes: number | null) =>
    bytes == null
      ? null
      : bytes < 1024
        ? format.number(bytes, { style: "unit", unit: "byte" })
        : bytes < 1024 * 1024
          ? format.number(bytes / 1024, {
              style: "unit",
              unit: "kilobyte",
              maximumFractionDigits: 0,
            })
          : format.number(bytes / 1024 / 1024, {
              style: "unit",
              unit: "megabyte",
              maximumFractionDigits: 1,
            });

  return (
    <article
      className={styles.document}
      data-issue-print={preview ? undefined : ""}
    >
      {!preview && (
        <style>{`@media print {
  @page issue {
    @top-left { content: ${cssString(`${ref} · ${runningTitle}`)}; }
    @bottom-left { content: ${cssString(`${data.workspaceName} · ${printedBy}`)}; }
  }
  @page issue:first {
    @top-left { content: none; }
  }
}`}</style>
      )}
      <p className={styles.masthead}>{data.workspaceName}</p>
      <header className={styles.header}>
        <div className={styles.crumbs}>
          {project && (
            <span
              className={styles.projectMark}
              style={{ "--project": project.color } as React.CSSProperties}
              aria-hidden="true"
            />
          )}
          <span>{project?.name}</span>
          <span className={styles.separator}>/</span>
          <span className={styles.ref}>{ref}</span>
        </div>
        <span className={styles.status}>
          <span
            className={styles.statusDot}
            style={
              {
                "--status": statusOf(issue.status)?.color,
              } as React.CSSProperties
            }
            aria-hidden="true"
          />
          {statusName(issue.status)}
        </span>
      </header>

      <h1 className={styles.title}>{issue.title}</h1>

      {issue.archivedAt && (
        <p className={styles.notice}>
          {tp("archivedOn", { date: dateTime(issue.archivedAt) })}
        </p>
      )}

      <section className={styles.section}>
        <h2>{tp("details")}</h2>
        <dl className={styles.properties}>
          {properties.map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      {show.description && visible.has("description") && (
        <section className={styles.section}>
          <h2>{t("issueMenu.mdDescription")}</h2>
          {isEmptyDoc(issue.description) ? (
            <p className={styles.empty}>{tp("noDescription")}</p>
          ) : (
            <RichText value={issue.description} className={styles.richText} />
          )}
        </section>
      )}

      {show.related &&
        visible.has("relations") &&
        issue.children.length > 0 && (
          <section className={styles.section}>
            <h2>
              {t("relations.subIssues")}
              <span className={styles.count}>
                {tp("progress", {
                  done: doneChildren,
                  total: issue.children.length,
                })}
              </span>
            </h2>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{tp("colKey")}</th>
                  <th>{tp("colTitle")}</th>
                  <th>{t("fields.status")}</th>
                  <th>{t("fields.assignee")}</th>
                </tr>
              </thead>
              <tbody>
                {issue.children.map((child) => (
                  <tr key={child.id}>
                    <td className={styles.ref}>
                      <a href={issueLink(child.project, child.key)}>
                        {prefixOf(child.project)}-{child.key}
                      </a>
                    </td>
                    <td>{child.title}</td>
                    <td>{statusName(child.status)}</td>
                    <td>{person(child.assignee) ?? none}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

      {show.related &&
        visible.has("relations") &&
        issue.relations.length > 0 && (
          <section className={styles.section}>
            <h2>{t("relations.title")}</h2>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{tp("colKind")}</th>
                  <th>{tp("colKey")}</th>
                  <th>{tp("colTitle")}</th>
                  <th>{t("fields.status")}</th>
                </tr>
              </thead>
              <tbody>
                {issue.relations.map((relation) => (
                  <tr key={relation.id}>
                    <td>{relationKind(relation)}</td>
                    <td className={styles.ref}>
                      <a
                        href={issueLink(
                          relation.issue.project,
                          relation.issue.key,
                        )}
                      >
                        {prefixOf(relation.issue.project)}-{relation.issue.key}
                      </a>
                    </td>
                    <td>{relation.issue.title}</td>
                    <td>{statusName(relation.issue.status)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

      {attachments.length > 0 && (
        <section className={styles.section}>
          <h2>{t("attachments.title")}</h2>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>{tp("colName")}</th>
                <th>{tp("colKind")}</th>
                <th>{tp("colAddedBy")}</th>
                <th>{tp("colDate")}</th>
              </tr>
            </thead>
            <tbody>
              {attachments.map((attachment) => (
                <tr key={attachment.id}>
                  <td>
                    {attachment.name}
                    {attachment.kind === "link" && attachment.url && (
                      <span className={styles.url}>{attachment.url}</span>
                    )}
                  </td>
                  <td>
                    {attachment.kind === "link"
                      ? tp("link")
                      : [tp("file"), size(attachment.size)]
                          .filter(Boolean)
                          .join(" · ")}
                  </td>
                  <td>{person(attachment.authorId) ?? none}</td>
                  <td>{date(attachment.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {show.comments && (
        <section className={styles.section}>
          <h2>
            {t("issueMenu.mdComments")}
            <span className={styles.count}>{issue.comments.length}</span>
          </h2>
          {threads.length ? (
            <ol className={styles.comments}>
              {threads.map((comment) => renderComment(comment, 0))}
            </ol>
          ) : (
            <p className={styles.empty}>{tp("noComments")}</p>
          )}
        </section>
      )}

      {show.activity && history.length > 0 && (
        <section className={styles.section}>
          <h2>{t("issueActivity.title")}</h2>
          <table className={`${styles.table} ${styles.history}`}>
            <thead>
              <tr>
                <th>{tp("colWhen")}</th>
                <th>{tp("colWho")}</th>
                <th>{tp("colChange")}</th>
              </tr>
            </thead>
            <tbody>
              {history.map(({ entry, count }) => {
                const action = auditActionMeta(entry.action);
                return (
                  <tr key={entry.id}>
                    <td>{dateTime(entry.createdAt)}</td>
                    <td>{actorDisplayName(entry.actorLabel)}</td>
                    <td>
                      {action.message
                        ? t(`audit.action.${action.message}`)
                        : entry.action}{" "}
                      {entry.targetLabel && (
                        <TargetLabel
                          text={entry.targetLabel}
                          action={entry.action}
                          meta={entry.meta}
                          personColor={entry.personColor}
                          projectRef={entry.projectRef}
                          workspaceRef={entry.workspaceRef}
                          hideRef
                        />
                      )}
                      {count > 1 && ` (${count}×)`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      <footer className={styles.footer}>
        <span>{printedBy}</span>
        <a
          className={styles.url}
          href={linkTo(issuePath(data.workspaceId, ref))}
        >
          {linkTo(issuePath(data.workspaceId, ref))}
        </a>
      </footer>
    </article>
  );
}
