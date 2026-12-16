"use client";

import { Icon } from "@iconify/react";
import { useFormatter, useTranslations } from "next-intl";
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
 * One webhook as a card, the dashboard widgets' look: its address, the
 * events as tinted chips, whose rights it delivers with, and the last
 * delivery in its HTTP colour. Hovering (or focusing) the status explains
 * the code; a refused or failed delivery says right on the card what went
 * wrong — the first thing anyone opening this page wants to know.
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

  return (
    <li
      className={styles.card}
      data-health={health}
      data-off={!hook.enabled || undefined}
    >
      <div className={styles.main}>
        <span className={styles.icon}>
          <Icon icon="lucide:webhook" width={17} />
        </span>

        <div className={styles.info}>
          <div className={styles.urlLine}>
            <span className={styles.url}>{hook.url}</span>
            {!hook.enabled && (
              <span className={styles.offTag}>{t("webhooks.off")}</span>
            )}
          </div>
          <ul className={styles.events}>
            {hook.events.map((event) => (
              <li key={event} className={styles.event}>
                {eventLabel[event]}
              </li>
            ))}
          </ul>
          <span className={styles.reach} data-reach={hook.reach.kind}>
            {hook.reach.kind !== "all" && (
              <Icon icon="lucide:eye-off" width={13} />
            )}
            {hook.reach.kind === "none"
              ? t("webhooks.reachNone", { name: hook.creatorName })
              : hook.reach.kind === "some"
                ? t("webhooks.reachSome", {
                    name: hook.creatorName,
                    count: hook.reach.hidden,
                  })
                : t("webhooks.reachAll", { name: hook.creatorName })}
          </span>
        </div>

        <div className={styles.side}>
          <DeliveryStatus hook={hook} health={health} />
          <div className={styles.controls}>
            <Switch
              id={`webhook-enabled-${hook.id}`}
              label={t("webhooks.colEnabled")}
              labelHidden
              checked={hook.enabled}
              disabled={pending}
              onChange={onToggle}
            />
            <Button
              variant="text"
              size="sm"
              icon={<Icon icon="lucide:trash-2" width={14} />}
              aria-label={t("actions.delete")}
              disabled={pending}
              onClick={onDelete}
            />
          </div>
        </div>
      </div>

      {deliveryFailed(health) && <DeliveryProblem hook={hook} />}
    </li>
  );
}

/** The last delivery's chip and when it was; hovering or focusing the chip
 *  explains the status. */
function DeliveryStatus({
  hook,
  health,
}: {
  hook: WebhookRow;
  health: DeliveryHealth;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const timeAgo = useTimeAgo();

  if (!hook.lastDeliveryAt)
    return <span className={styles.never}>{t("webhooks.neverDelivered")}</span>;

  const status = hook.lastDeliveryStatus;
  const title =
    status === null
      ? t("webhooks.deliveryError")
      : `${status} ${REASON_PHRASES[status] ?? ""}`.trim();
  const explanation =
    status === null
      ? t(`webhooks.net.${networkFailure(hook.lastDeliveryError)}`)
      : t(`webhooks.http.${statusExplanation(status)}`);

  return (
    <div className={styles.delivery}>
      <span className={styles.statusWrap}>
        <button
          type="button"
          className={styles.status}
          data-health={health}
          aria-describedby={`webhook-status-${hook.id}`}
        >
          {status ?? t("webhooks.deliveryError")}
        </button>
        <span
          id={`webhook-status-${hook.id}`}
          role="tooltip"
          className={styles.explain}
        >
          <strong>{title}</strong>
          {explanation}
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

/** Under a refused or failed delivery: what happened and what to check,
 *  and for a connection error the raw message too. */
function DeliveryProblem({ hook }: { hook: WebhookRow }) {
  const t = useTranslations();
  const status = hook.lastDeliveryStatus;

  return (
    <div className={styles.problem}>
      <Icon
        icon="lucide:circle-alert"
        width={15}
        className={styles.problemIcon}
      />
      <div className={styles.problemBody}>
        <p className={styles.problemTitle}>
          {t("webhooks.problemTitle")}
          {status !== null && (
            <span className={styles.problemCode}>
              {status} {REASON_PHRASES[status] ?? ""}
            </span>
          )}
        </p>
        <p className={styles.problemText}>
          {status === null
            ? t(`webhooks.net.${networkFailure(hook.lastDeliveryError)}`)
            : t(`webhooks.http.${statusExplanation(status)}`)}
        </p>
        {status === null && hook.lastDeliveryError && (
          <code className={styles.raw} title={t("webhooks.problemRaw")}>
            {hook.lastDeliveryError}
          </code>
        )}
      </div>
    </div>
  );
}
