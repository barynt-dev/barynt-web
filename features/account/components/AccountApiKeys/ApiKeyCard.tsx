"use client";

import { Icon } from "@iconify/react";
import { useFormatter, useNow, useTranslations } from "next-intl";
import { Button } from "@/components/ui/atoms/Button/Button";
import { CopyButton } from "@/components/ui/layout/CopyButton/CopyButton";
import type { ApiKeyInfo } from "@/features/account/types";
import { usePreferences } from "@/lib/preferences/PreferencesContext";
import { useTimeAgo } from "@/lib/utils/useTimeAgo";
import styles from "./apiKeyCard.module.scss";

/** `useTimeAgo` turns to a date from five weeks on. */
const RELATIVE_UNTIL_MS = 35 * 24 * 60 * 60 * 1000;

interface Props {
  apiKey: ApiKeyInfo;
  pending: boolean;
  onRevoke: () => void;
}

/** The id of a card's name — focused after a revoke, when the button that
 *  had the focus is gone. */
export const apiKeyNameId = (id: string) => `api-key-name-${id}`;

/**
 * One API key as a card, in the webhook cards' look (`WebhookCard`): the
 * name and its control on top, the scopes, then a footer with the prefix,
 * created and expiry on the left and the last use in the bottom-right
 * corner. A revoked or expired key says so next to its name and steps back;
 * only a working key can be revoked.
 */
export function ApiKeyCard({ apiKey, pending, onRevoke }: Props) {
  const t = useTranslations("apiKeys");
  const format = useFormatter();
  const timeAgo = useTimeAgo();
  const { dateFormat } = usePreferences();
  // The server's moment on the first render (the provider passes it on, so
  // nothing differs at hydration), then once a minute: a key that expires
  // while the page is open turns "expired" without a reload.
  const now = useNow({ updateInterval: 60_000 });
  const date = (value: Date) => format.dateTime(value, { dateStyle: "medium" });
  const full = (value: Date) =>
    format.dateTime(value, { dateStyle: "medium", timeStyle: "short" });

  // The same test the server makes per request (`lib/api-auth.ts`).
  const expired =
    !apiKey.revokedAt &&
    !!apiKey.expiresAt &&
    apiKey.expiresAt.getTime() <= now.getTime();
  const state = apiKey.revokedAt ? "revoked" : expired ? "expired" : null;
  const revokeLabel = t("revokeLabel", { name: apiKey.name });

  const lastUsed = apiKey.lastUsedAt;
  const lastUsedText = lastUsed
    ? // A relative time reads "Last used 2 h ago"; a date needs "on".
      dateFormat === "absolute" ||
      now.getTime() - lastUsed.getTime() >= RELATIVE_UNTIL_MS
      ? t("lastUsedOn", { date: timeAgo(lastUsed.getTime()) })
      : t("lastUsed", { when: timeAgo(lastUsed.getTime()) })
    : t("neverUsed");

  return (
    <li className={styles.card} data-off={state ?? undefined}>
      <div className={styles.head}>
        <span
          id={apiKeyNameId(apiKey.id)}
          tabIndex={-1}
          className={styles.name}
          title={apiKey.name}
        >
          {apiKey.name}
        </span>
        {state ? (
          <span className={styles.offTag}>
            {state === "revoked" ? t("statusRevoked") : t("statusExpired")}
          </span>
        ) : (
          // The old table said "active" in a column; the card only marks a
          // key that no longer works — a screen reader still hears it.
          <span className={styles.srOnly}>{t("statusActive")}</span>
        )}
        {!state && (
          <div className={styles.controls}>
            <Button
              variant="text"
              size="sm"
              icon={<Icon icon="lucide:trash-2" width={14} aria-hidden />}
              aria-label={revokeLabel}
              title={revokeLabel}
              disabled={pending}
              onClick={onRevoke}
            />
          </div>
        )}
      </div>

      <ul className={styles.scopes} aria-label={t("scopesLabel")}>
        {apiKey.scopes.map((scope) => (
          <li key={scope} className={styles.scope}>
            {scope}
          </li>
        ))}
      </ul>

      <div className={styles.foot}>
        <div className={styles.meta}>
          <span className={styles.prefix}>
            <span className={styles.prefixLabel}>{t("prefixLabel")}</span>
            <code>{apiKey.prefix}…</code>
            <CopyButton
              value={apiKey.prefix}
              label={t("copyPrefix", { name: apiKey.name })}
              copiedLabel={t("prefixCopied")}
            />
          </span>
          <span>{t("createdOn", { date: date(apiKey.createdAt) })}</span>
          {apiKey.revokedAt ? (
            <span>{t("revokedOn", { date: date(apiKey.revokedAt) })}</span>
          ) : (
            <span data-tone={expired ? "expired" : undefined}>
              {apiKey.expiresAt
                ? t(expired ? "expiredOn" : "expiresOn", {
                    date: date(apiKey.expiresAt),
                  })
                : t("expiryNever")}
            </span>
          )}
        </div>
        {lastUsed ? (
          <time
            className={styles.used}
            dateTime={lastUsed.toISOString()}
            title={full(lastUsed)}
          >
            {lastUsedText}
          </time>
        ) : (
          <span className={styles.used}>{lastUsedText}</span>
        )}
      </div>
    </li>
  );
}
