import { Icon } from "@iconify/react";
import type { Metadata } from "next";
import { getFormatter, getTimeZone, getTranslations } from "next-intl/server";
import { cache } from "react";
import { Avatar } from "@/components/ui/atoms/Avatar/Avatar";
import buttonStyles from "@/components/ui/atoms/Button/button.module.scss";
import { Label } from "@/components/ui/atoms/Label/Label";
import { RichText } from "@/components/ui/atoms/RichText/RichText";
import { BackButton } from "@/components/ui/layout/NotFoundPage/BackButton";
import errorStyles from "@/components/ui/layout/NotFoundPage/notFoundPage.module.scss";
import { PublicFooter } from "@/components/ui/layout/PublicPage/PublicFooter";
import { PublicShell } from "@/components/ui/layout/PublicPage/PublicShell";
import { getPublicViewer } from "@/components/ui/layout/PublicPage/viewer";
import { getIssueByRef } from "@/features/issues/data/queries";
import {
  type PublicFieldValue,
  resolvePublicLink,
} from "@/features/issues/data/shared-issue";
import {
  ESTIMATE_UNIT_MESSAGE_KEY,
  formatEstimateValue,
  hoursToEstimate,
} from "@/features/issues/fields/estimate";
import {
  PriorityIcon,
  StatusIcon,
  TypeIcon,
} from "@/features/issues/fields/IssueIcons/IssueIcons";
import {
  CUSTOM_FIELD_TYPE_ICONS,
  FIELD_ICONS,
} from "@/features/issues/widgets/model/field-icons";
import { Link, redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { formatFieldDate } from "@/lib/custom-fields/datetime";
import { fullName } from "@/lib/utils/string";
import { CopyShareLinkButton } from "./CopyShareLinkButton";
import styles from "./page.module.scss";

export const dynamic = "force-dynamic";

const loadLink = cache(resolvePublicLink);

type Params = { locale: string; token: string };

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const { token } = await params;
  const { issue } = await loadLink(token);
  return { title: issue?.title || issue?.identifier || "Issue" };
}

/**
 * A publicly shared issue — read-only, no login.
 *
 * The token in the path is the authorization — that's why this page lives in
 * the `(auth)` route group and is reachable without a session (`proxy.ts`).
 *
 * Only an accessible link can expose ticket details or redirect to the app.
 *
 * Anyone opening the link with a session that already has `project.view` for
 * this issue never even sees the snapshot — `getIssueByRef` (the same query
 * as the signed-in detail page, including its own permission check) decides
 * that on the spot, without evaluating the session here at all. With edit
 * rights, the person consequently lands directly in the editable view there.
 *
 * It looks like the issue page in the app, read-only: the property tiles
 * (assignee, status, type, priority) and the widget cards (description,
 * comments, labels, details) with the same icons and tones — rebuilt here
 * from plain markup instead of reusing the app's widgets, which carry
 * pickers and actions this page must never offer.
 *
 * Which of these appear is the project's choice: each widget's "Show on
 * the public page" switch in its shared layout (`issue-public.ts`).
 * `getIssueByShareToken` doesn't even load what is off; `issue.shown` says
 * what to draw. Planning fields and custom fields can be switched on too.
 *
 * Its own theme instead of the app-wide one (`PublicShell`): whoever
 * lands here is usually not signed in, so it follows their system.
 */
export default async function SharedIssuePage({
  params,
}: {
  params: Promise<Params>;
}) {
  const { locale, token } = await params;
  const [t, format, timeZone, { issue, reason }] = await Promise.all([
    getTranslations(),
    getFormatter(),
    getTimeZone(),
    loadLink(token),
  ]);

  if (!issue) {
    const [title, description] = {
      blocked: [t("share.blockedTitle"), t("share.blockedText")],
      expired: [t("share.expiredTitle"), t("share.expiredText")],
      invalid: [t("share.invalidTitle"), t("share.invalidText")],
    }[reason];
    return (
      <PublicShell unavailable viewer={await getPublicViewer()}>
        <main className={errorStyles.unavailable}>
          <svg
            className={errorStyles.art}
            viewBox="0 0 206 114"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <ellipse
              cx="104"
              cy="58"
              rx="95"
              ry="38"
              strokeDasharray="2 6"
              opacity=".27"
              transform="rotate(-13 104 58)"
            />
            <g transform="rotate(-9 71 60)">
              <path
                d="M37 24H114L106 38L114 50L105 63L111 73L100 93H37Q28 93 28 84V68A10 10 0 0 0 28 48V33Q28 24 37 24Z"
                fill="var(--surface-container)"
              />
              <circle cx="48" cy="42" r="5" fill="currentColor" stroke="none" />
              <path
                d="M61 42H91M43 60H88M43 71H69"
                strokeWidth="4"
                opacity=".55"
              />
            </g>
            <g transform="rotate(13 150 66)">
              <path
                d="M127 31H167Q176 31 176 40V55A10 10 0 0 0 176 75V91Q176 100 167 100H115L126 80L120 70L129 57L121 45Z"
                fill="var(--surface-container)"
              />
              <path d="M145 42V90" strokeDasharray="4 5" opacity=".6" />
            </g>
            <path d="M115 12L118 4M124 17L132 12M105 99L102 107M96 96L89 102" />
            <path
              d="M23 15V25M18 20H28M186 79V87M182 83H190"
              stroke="var(--secondary)"
            />
          </svg>
          <h1>{title}</h1>
          <p>{description}</p>
          <div className={errorStyles.actions}>
            <Link href="/" className={errorStyles.primary}>
              <Icon icon="lucide:house" width={16} />
              {t("notFound.home")}
            </Link>
            <BackButton label={t("notFound.back")} />
          </div>
        </main>
        <PublicFooter />
      </PublicShell>
    );
  }

  const real = await getIssueByRef(issue.workspaceId, issue.identifier);
  if (real) {
    redirect({
      href: `/${issue.workspaceId}/issue/${issue.identifier}`,
      locale: locale as Locale,
    });
  }

  const viewer = await getPublicViewer();
  const now = new Date();
  const { shown, planning } = issue;
  const hasProperties =
    shown.assignee || shown.status || shown.type || shown.priority;
  const planningRows = [
    planning.dueDate !== undefined && {
      key: "dueDate",
      icon: FIELD_ICONS.dueDate,
      label: t("fields.dueDate"),
      value: planning.dueDate
        ? format.dateTime(planning.dueDate, { dateStyle: "medium" })
        : null,
    },
    planning.storyPoints !== undefined && {
      key: "storyPoints",
      icon: FIELD_ICONS.storyPoints,
      label: t("fields.storyPoints"),
      value: planning.storyPoints?.toString() ?? null,
    },
    planning.estimate !== undefined && {
      key: "estimate",
      icon: FIELD_ICONS.estimateHours,
      label: t("fields.estimateHours"),
      value: planning.estimate
        ? `${formatEstimateValue(
            hoursToEstimate(planning.estimate.hours, planning.estimate.unit),
          )} ${t(ESTIMATE_UNIT_MESSAGE_KEY[planning.estimate.unit])}`
        : null,
    },
  ].filter((row) => row !== false);
  const fieldText = (field: PublicFieldValue): string => {
    const { value } = field;
    switch (field.type) {
      case "SELECT":
      case "MULTI_SELECT":
        return (field.choices ?? []).map((c) => c.label).join(", ");
      case "CHECKBOX":
        return value === true ? t("customFields.yes") : t("customFields.no");
      case "DATE":
        return typeof value === "string"
          ? formatFieldDate(value, {
              mode: field.dateMode,
              dateFormat: "medium",
              timeFormat: "24h",
              timeZone: timeZone ?? "UTC",
              locale,
            })
          : "";
      case "NUMBER": {
        if (typeof value !== "number") return String(value);
        const places = field.numberDecimals ?? 2;
        const formatted = format.number(
          value,
          field.numberMode === "DECIMAL"
            ? { minimumFractionDigits: places, maximumFractionDigits: places }
            : field.numberMode === "INTEGER"
              ? { maximumFractionDigits: 0 }
              : { maximumFractionDigits: 10 },
        );
        return field.numberUnit
          ? `${formatted}\u202F${field.numberUnit}`
          : formatted;
      }
      case "URL":
        return field.title || String(value);
      default:
        return String(value);
    }
  };

  const sharedByName = issue.sharedBy
    ? fullName(issue.sharedBy)
    : t("share.unknownSharer");

  return (
    <PublicShell viewer={viewer}>
      <div className={styles.main}>
        <div className={styles.content}>
          {issue.sharedAt && (
            <div className={styles.banner}>
              <Avatar avatar={issue.sharedBy} size={28} placeholder />
              <p className={styles.bannerText}>
                {t("share.sharedBy", {
                  actor: sharedByName,
                  date: format.dateTime(issue.sharedAt, { dateStyle: "long" }),
                })}
              </p>
              {issue.expiresAt && (
                <span className={styles.bannerExpiry}>
                  {t("share.expiresOn", {
                    date: format.dateTime(issue.expiresAt, {
                      dateStyle: "medium",
                    }),
                  })}
                </span>
              )}
            </div>
          )}

          <div className={styles.layout}>
            <header className={styles.head}>
              <p className={styles.path}>
                {shown.project && (
                  <>
                    <span className={styles.project}>{issue.projectName}</span>
                    <span aria-hidden="true">/</span>
                  </>
                )}
                <span className={styles.identifier}>{issue.identifier}</span>
                {shown.created && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      {t("share.createdAgo", {
                        time: format.relativeTime(issue.createdAt, now),
                      })}
                    </span>
                  </>
                )}
              </p>
              <h1 className={styles.title}>
                {shown.title ? issue.title : issue.identifier}
              </h1>
            </header>

            <div className={styles.column}>
              {shown.description && (
                <Card
                  tone="description"
                  icon={FIELD_ICONS.description}
                  title={t("fields.description")}
                >
                  <RichText
                    value={issue.description}
                    className={styles.description}
                  />
                </Card>
              )}

              {shown.comments && (
                <Card
                  tone="comments"
                  icon={FIELD_ICONS.comments}
                  title={t("comments.title")}
                  subtitle={t("share.comments", {
                    count: issue.comments.length,
                  })}
                >
                  {issue.comments.length === 0 ? (
                    <p className={styles.empty}>{t("share.noComments")}</p>
                  ) : (
                    <ol className={styles.commentList}>
                      {issue.comments.map((comment) => (
                        <li key={comment.id} className={styles.comment}>
                          <Avatar avatar={comment.author} size={28} />
                          <div className={styles.commentBody}>
                            <div className={styles.commentHead}>
                              <span className={styles.commentAuthor}>
                                {fullName(comment.author)}
                              </span>
                              <time dateTime={comment.created.toISOString()}>
                                {format.relativeTime(comment.created, now)}
                              </time>
                            </div>
                            <RichText value={comment.body} />
                          </div>
                        </li>
                      ))}
                    </ol>
                  )}
                </Card>
              )}
            </div>

            <aside className={styles.side}>
              {hasProperties && (
                <dl className={styles.properties}>
                  {shown.assignee && (
                    <Property
                      icon={FIELD_ICONS.assignee}
                      label={t("fields.assignee")}
                    >
                      {issue.assignee ? (
                        <>
                          <Avatar avatar={issue.assignee} size={20} />
                          {fullName(issue.assignee)}
                        </>
                      ) : (
                        <span className={styles.muted}>
                          {t("share.sidebarUnassigned")}
                        </span>
                      )}
                    </Property>
                  )}
                  {issue.status && (
                    <Property
                      icon={FIELD_ICONS.status}
                      label={t("fields.status")}
                    >
                      <StatusIcon
                        status={issue.status.key}
                        color={issue.status.color}
                        icon={issue.status.icon}
                      />
                      {issue.status.name}
                    </Property>
                  )}
                  {issue.type && (
                    <Property icon={FIELD_ICONS.type} label={t("fields.type")}>
                      <TypeIcon
                        type={issue.type.key}
                        color={issue.type.color}
                        icon={issue.type.icon}
                      />
                      {issue.type.name}
                    </Property>
                  )}
                  {issue.priority && (
                    <Property
                      icon={FIELD_ICONS.priority}
                      label={t("fields.priority")}
                    >
                      <PriorityIcon
                        priority={issue.priority.level}
                        icon={issue.priority.icon}
                        urgent={issue.priority.urgent}
                      />
                      {issue.priority.name}
                    </Property>
                  )}
                </dl>
              )}

              {issue.labels.length > 0 && (
                <Card
                  tone="labels"
                  icon={FIELD_ICONS.labels}
                  title={t("fields.labels")}
                  subtitle={t("issueWidgets.labelsCount", {
                    count: issue.labels.length,
                  })}
                >
                  <div className={styles.labelRow}>
                    {issue.labels.map((label) => (
                      <Label
                        key={label.id}
                        color={label.color}
                        look="tint"
                        symbol="none"
                      >
                        {label.name}
                      </Label>
                    ))}
                  </div>
                </Card>
              )}

              {planningRows.length > 0 && (
                <Card
                  tone="planning"
                  icon={FIELD_ICONS.estimateHours}
                  title={t("share.planning")}
                >
                  <dl className={styles.details}>
                    {planningRows.map((row) => (
                      <div key={row.key}>
                        <dt>{row.label}</dt>
                        <dd>
                          {row.value ?? <span className={styles.muted}>—</span>}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </Card>
              )}

              {issue.customFields.length > 0 && (
                <Card
                  tone="fields"
                  icon={CUSTOM_FIELD_TYPE_ICONS.TEXT}
                  title={t("share.customFields")}
                >
                  <dl className={styles.details}>
                    {issue.customFields.map((field) => (
                      <div key={field.id}>
                        <dt>
                          <Icon
                            icon={
                              field.icon ?? CUSTOM_FIELD_TYPE_ICONS[field.type]
                            }
                            width={13}
                          />
                          {field.name}
                        </dt>
                        <dd>
                          {field.person ? (
                            <>
                              <Avatar avatar={field.person} size={18} />
                              {fullName(field.person)}
                            </>
                          ) : field.choices ? (
                            field.choices.map((choice) => (
                              <Label
                                key={choice.label}
                                color={choice.color ?? undefined}
                                look="tint"
                                symbol="none"
                              >
                                {choice.label}
                              </Label>
                            ))
                          ) : field.type === "URL" ? (
                            <a
                              href={String(field.value)}
                              target="_blank"
                              rel="noopener noreferrer nofollow"
                            >
                              {fieldText(field)}
                            </a>
                          ) : (
                            fieldText(field)
                          )}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </Card>
              )}

              <Card
                tone="details"
                icon={FIELD_ICONS.details}
                title={t("fields.details")}
              >
                <dl className={styles.details}>
                  {shown.project && (
                    <div>
                      <dt>{t("fields.project")}</dt>
                      <dd>{issue.projectName}</dd>
                    </div>
                  )}
                  {shown.creator && (
                    <div>
                      <dt>{t("share.sidebarReporter")}</dt>
                      <dd>
                        <Avatar avatar={issue.reporter} size={18} />
                        {fullName(issue.reporter)}
                      </dd>
                    </div>
                  )}
                  {shown.created && (
                    <div>
                      <dt>{t("fields.created")}</dt>
                      <dd>
                        {format.dateTime(issue.createdAt, {
                          dateStyle: "medium",
                        })}
                      </dd>
                    </div>
                  )}
                  {shown.updated && (
                    <div>
                      <dt>{t("fields.updated")}</dt>
                      <dd>{format.relativeTime(issue.updatedAt, now)}</dd>
                    </div>
                  )}
                  <div>
                    <dt>{t("share.sidebarVisibility")}</dt>
                    <dd>{t("share.sidebarVisibilityPublic")}</dd>
                  </div>
                </dl>
                <CopyShareLinkButton
                  copyLabel={t("members.inviteLinkCopy")}
                  copiedLabel={t("members.inviteLinkCopied")}
                />
              </Card>
            </aside>
          </div>
        </div>

        {!viewer && (
          <div className={styles.bottom}>
            <div className={styles.cta}>
              <div>
                <h2 className={styles.ctaTitle}>{t("share.ctaTitle")}</h2>
                <p className={styles.ctaDesc}>
                  {t("share.ctaDesc", { workspace: issue.workspaceName })}
                </p>
              </div>
              <div className={styles.ctaActions}>
                <Link
                  href="/login"
                  className={[
                    buttonStyles.btn,
                    buttonStyles.outline,
                    buttonStyles.md,
                  ].join(" ")}
                >
                  {t("actions.signIn")}
                </Link>
                <Link
                  href="/register"
                  className={[
                    buttonStyles.btn,
                    buttonStyles.primary,
                    buttonStyles.md,
                  ].join(" ")}
                >
                  {t("actions.requestAccess")}
                </Link>
              </div>
            </div>
          </div>
        )}
      </div>
      <PublicFooter />
    </PublicShell>
  );
}

/**
 * A widget card as on the issue page: a tinted tile with the field's icon,
 * its name (and a second line), the content below.
 */
function Card({
  tone,
  icon,
  title,
  subtitle,
  children,
}: {
  tone:
    | "description"
    | "comments"
    | "labels"
    | "planning"
    | "fields"
    | "details";
  icon: string;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={styles.widget} data-tone={tone}>
      <header className={styles.widgetHead}>
        <span className={styles.widgetTile}>
          <Icon icon={icon} width={20} />
        </span>
        <div>
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
      </header>
      {children}
    </section>
  );
}

/** A property tile of the group at the top of the sidebar. */
function Property({
  icon,
  label,
  children,
}: {
  icon: string;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className={styles.property}>
      <dt>
        <Icon icon={icon} width={13} />
        {label}
      </dt>
      <dd>{children}</dd>
    </div>
  );
}
