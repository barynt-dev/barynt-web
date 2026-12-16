"use client";

import { Icon } from "@iconify/react";
import { useFormatter, useTranslations } from "next-intl";
import { Fragment, useState } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { Switch } from "@/components/ui/atoms/Switch/Switch";
import {
  type DeliveryHealth,
  deliveryFailed,
  deliveryHealth,
  networkFailure,
  REASON_PHRASES,
  statusExplanation,
} from "@/features/webhooks/delivery";
import type { WebhookRow } from "@/features/webhooks/types";
import { useTimeAgo } from "@/lib/utils/useTimeAgo";
import type { WebhookEvent } from "@/lib/webhooks/events";
import styles from "./webhookCard.module.scss";

interface Props {
  hook: WebhookRow;
  eventLabel: Record<WebhookEvent, string>;
  pending: boolean;
  onToggle: (enabled: boolean) => void;
  onDelete: () => void;
}

/**
 * One webhook as a card, in the dashboard widgets' look. Everything has a
 * fixed place: the address and its controls on top, the events, then a
 * footer with who it delivers for on the left and the last delivery (status
 * and time) in the bottom-right corner. Hovering or focusing the status
 * explains the code; when a delivery failed, the status also unfolds what
 * went wrong under the card.
 */
export function WebhookCard({
  hook,
  eventLabel,
  pending,
  onToggle,
  onDelete,
}: Props) {
  const t = useTranslations();
  const health = deliveryHealth(hook);
  const failed = deliveryFailed(health);
  const [open, setOpen] = useState(false);
  const problemId = `webhook-problem-${hook.id}`;

  return (
    <li
      className={styles.card}
      data-health={health}
      data-off={!hook.enabled || undefined}
    >
      <div className={styles.head}>
        <span className={styles.url} title={hook.url}>
          {breakable(hook.url)}
        </span>
        {!hook.enabled && (
          <span className={styles.offTag}>{t("webhooks.off")}</span>
        )}
        <div className={styles.controls}>
          <Switch
            id={`webhook-enabled-${hook.id}`}
            label={t("webhooks.toggleLabel", { url: hook.url })}
            labelHidden
            checked={hook.enabled}
            disabled={pending}
            onChange={onToggle}
          />
          <Button
            variant="text"
            size="sm"
            icon={<Icon icon="lucide:trash-2" width={14} aria-hidden />}
            aria-label={t("webhooks.deleteLabel", { url: hook.url })}
            disabled={pending}
            onClick={onDelete}
          />
        </div>
      </div>

      <ul className={styles.events}>
        {hook.events.map((event) => (
          <li key={event} className={styles.event}>
            {eventLabel[event]}
          </li>
        ))}
      </ul>

      <div className={styles.foot}>
        <span
          className={styles.reach}
          title={t("webhooks.scopeTitle", { name: hook.creatorName })}
        >
          <span>{t("webhooks.createdBy", { name: hook.creatorName })}</span>
          <span className={styles.scope} data-reach={hook.reach.kind}>
            {hook.reach.kind !== "all" && (
              <Icon icon="lucide:eye-off" width={13} aria-hidden />
            )}
            {hook.reach.kind === "none"
              ? t("webhooks.scopeNone")
              : hook.reach.kind === "some"
                ? t("webhooks.scopeSome", { count: hook.reach.hidden })
                : t("webhooks.scopeAll")}
          </span>
        </span>
        <DeliveryStatus
          hook={hook}
          health={health}
          disclosure={
            failed
              ? { open, controls: problemId, toggle: () => setOpen(!open) }
              : null
          }
        />
      </div>

      {failed && open && <DeliveryProblem id={problemId} hook={hook} />}
    </li>
  );
}

/** The last delivery's chip and when it was. Hovering or focusing the chip
 *  explains the status; after a failure the chip also opens the details. */
function DeliveryStatus({
  hook,
  health,
  disclosure,
}: {
  hook: WebhookRow;
  health: DeliveryHealth;
  disclosure: { open: boolean; controls: string; toggle: () => void } | null;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const timeAgo = useTimeAgo();
  const explanation = useExplanation(hook);

  if (!hook.lastDeliveryAt)
    return <span className={styles.never}>{t("webhooks.neverDelivered")}</span>;

  const status = hook.lastDeliveryStatus;
  const tipId = `webhook-status-${hook.id}`;

  return (
    <div className={styles.delivery}>
      <span className={styles.statusWrap}>
        <button
          type="button"
          className={styles.status}
          data-health={health}
          aria-describedby={tipId}
          aria-expanded={disclosure ? disclosure.open : undefined}
          aria-controls={disclosure?.open ? disclosure.controls : undefined}
          onClick={disclosure?.toggle}
        >
          {status ?? t("webhooks.deliveryError")}
          {disclosure && (
            <Icon
              icon="lucide:chevron-down"
              width={13}
              className={styles.chevron}
              aria-hidden
            />
          )}
        </button>
        <span id={tipId} role="tooltip" className={styles.explain}>
          <strong>{statusTitle(status, t("webhooks.deliveryError"))}</strong>
          {explanation}
          {disclosure && !disclosure.open && (
            <em className={styles.explainHint}>{t("webhooks.problemHint")}</em>
          )}
        </span>
      </span>
      <time
        className={styles.when}
        dateTime={hook.lastDeliveryAt.toISOString()}
        title={format.dateTime(hook.lastDeliveryAt, {
          dateStyle: "medium",
          timeStyle: "short",
        })}
      >
        {timeAgo(hook.lastDeliveryAt.getTime())}
      </time>
    </div>
  );
}

/** Unfolded from a failed delivery's chip: what happened and what to check,
 *  and for a connection error the raw message. */
function DeliveryProblem({ id, hook }: { id: string; hook: WebhookRow }) {
  const t = useTranslations();
  const explanation = useExplanation(hook);
  const status = hook.lastDeliveryStatus;

  return (
    <div id={id} className={styles.problem}>
      <p className={styles.problemTitle}>
        {t("webhooks.problemTitle")}
        <span className={styles.problemCode}>
          {statusTitle(status, t("webhooks.deliveryError"))}
        </span>
      </p>
      <p className={styles.problemText}>{explanation}</p>
      {status === null && hook.lastDeliveryError && (
        <code className={styles.raw} title={t("webhooks.problemRaw")}>
          {hook.lastDeliveryError}
        </code>
      )}
    </div>
  );
}

/** "401 Unauthorized", or the label for a delivery that got no answer. */
function statusTitle(status: number | null, noAnswer: string): string {
  return status === null
    ? noAnswer
    : `${status} ${REASON_PHRASES[status] ?? ""}`.trim();
}

/** What the last delivery's outcome means, in plain words. */
function useExplanation(hook: WebhookRow): string {
  const t = useTranslations("webhooks");
  return hook.lastDeliveryStatus === null
    ? t(`net.${networkFailure(hook.lastDeliveryError)}`)
    : t(`http.${statusExplanation(hook.lastDeliveryStatus)}`);
}

/** The address with break opportunities after its slashes, so a narrow card
 *  wraps it between path segments rather than mid-word. */
function breakable(url: string) {
  return url.split(/(?<=\/)(?!\/)/).map((part, i, parts) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: a fixed split of one string
    <Fragment key={i}>
      {part}
      {i < parts.length - 1 && <wbr />}
    </Fragment>
  ));
}
