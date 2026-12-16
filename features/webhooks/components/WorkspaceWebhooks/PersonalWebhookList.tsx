"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { Avatar } from "@/components/ui/atoms/Avatar/Avatar";
import { Button } from "@/components/ui/atoms/Button/Button";
import { deliveryHealth } from "@/features/webhooks/delivery";
import type { PersonalWebhookSummary } from "@/features/webhooks/types";
import styles from "./personalWebhookList.module.scss";

interface Props {
  hooks: PersonalWebhookSummary[];
  pending: boolean;
  onSuspend: (id: string, suspended: boolean) => void;
}

/**
 * The members' personal webhooks, for a workspace admin (BARY-266): whose
 * each one is, what it listens to and how its last delivery went — never
 * its address or secret, those are the owner's. The one thing an admin can
 * do is block one (and free it again).
 */
export function PersonalWebhookList({ hooks, pending, onSuspend }: Props) {
  const t = useTranslations("webhooks");

  return (
    <section className={styles.section} aria-labelledby="personal-webhooks">
      <div className={styles.head}>
        <h2 id="personal-webhooks" className={styles.title}>
          {t("personalTitle")}
        </h2>
        <p className={styles.desc}>{t("personalAdminDesc")}</p>
      </div>
      <ul className={styles.list}>
        {hooks.map((hook) => (
          <li
            key={hook.id}
            className={styles.row}
            data-off={
              hook.suspended ||
              !hook.enabled ||
              hook.ownerGone ||
              hook.notAllowed ||
              undefined
            }
          >
            <Avatar avatar={hook.owner} size={24} />
            <div className={styles.text}>
              <span className={styles.name}>{hook.owner.name}</span>
              <span className={styles.meta}>
                {t("personalEvents", { count: hook.eventCount })}
                {" · "}
                {hook.onlyMine ? t("filterMine") : t("filterAll")}
              </span>
            </div>
            <State hook={hook} />
            <Button
              variant="text"
              size="sm"
              disabled={pending}
              icon={
                <Icon
                  icon={hook.suspended ? "lucide:circle-check" : "lucide:ban"}
                  width={14}
                  aria-hidden
                />
              }
              aria-label={
                hook.suspended
                  ? t("unsuspendLabel", { name: hook.owner.name })
                  : t("suspendLabel", { name: hook.owner.name })
              }
              onClick={() => onSuspend(hook.id, !hook.suspended)}
            >
              {hook.suspended ? t("unsuspend") : t("suspend")}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Why it delivers nothing — or the last delivery's code. */
function State({ hook }: { hook: PersonalWebhookSummary }) {
  const t = useTranslations("webhooks");
  if (hook.suspended)
    return (
      <span className={styles.state} data-tone="error">
        {t("suspended")}
      </span>
    );
  if (hook.ownerGone)
    return (
      <span className={styles.state} data-tone="warn">
        {t("ownerGone")}
      </span>
    );
  if (hook.notAllowed)
    return (
      <span className={styles.state} data-tone="warn">
        {t("notAllowed")}
      </span>
    );
  if (!hook.enabled) return <span className={styles.state}>{t("off")}</span>;
  const health = deliveryHealth(hook);
  if (health === "none")
    return <span className={styles.quiet}>{t("neverDelivered")}</span>;
  return (
    <span className={styles.state} data-health={health}>
      {hook.lastDeliveryStatus ?? t("deliveryError")}
    </span>
  );
}
