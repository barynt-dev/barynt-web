"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import button from "@/components/ui/atoms/Button/button.module.scss";
import { CopyField } from "@/components/ui/atoms/CopyField/CopyField";
import { Switch } from "@/components/ui/atoms/Switch/Switch";
import {
  disableIssueShare,
  enableIssueShare,
} from "@/features/issues/data/actions";
import styles from "./issueSharePanel.module.scss";

const socialChannels = [
  {
    label: "WhatsApp",
    icon: "logos:whatsapp-icon",
    url: "https://wa.me/",
    parameter: "text",
  },
  {
    label: "Facebook",
    icon: "logos:facebook",
    url: "https://www.facebook.com/sharer/sharer.php",
    parameter: "u",
  },
  {
    label: "LinkedIn",
    icon: "logos:linkedin-icon",
    url: "https://www.linkedin.com/sharing/share-offsite/",
    parameter: "url",
  },
  {
    label: "Telegram",
    icon: "logos:telegram",
    url: "https://t.me/share/url",
    parameter: "url",
  },
  {
    label: "X",
    icon: "logos:x",
    url: "https://x.com/intent/tweet",
    parameter: "url",
  },
  {
    label: "Reddit",
    icon: "logos:reddit-icon",
    url: "https://www.reddit.com/submit",
    parameter: "url",
  },
  {
    label: "Bluesky",
    icon: "logos:bluesky",
    url: "https://bsky.app/intent/compose",
    parameter: "text",
  },
];

interface IssueSharePanelProps {
  internalUrl: string;
  issueId?: string;
  shareUrl: string | null;
  onShareUrlChange: (url: string | null) => void;
  onPeople?: () => void;
  onEmail?: (url: string) => void;
  /** The floating version supplies its own header and close button. */
  onClose?: () => void;
}

export function IssueSharePanel({
  internalUrl,
  issueId,
  shareUrl: initialShareUrl,
  onShareUrlChange,
  onPeople,
  onEmail,
  onClose,
}: IssueSharePanelProps) {
  const t = useTranslations();
  const panel = useRef<HTMLDivElement>(null);
  const [shareUrl, setShareUrl] = useState(initialShareUrl);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const floating = onClose !== undefined;

  useEffect(() => {
    setShareUrl(initialShareUrl);
  }, [initialShareUrl]);

  useEffect(() => {
    if (floating) panel.current?.focus({ preventScroll: true });
  }, [floating]);

  const togglePublicLink = (enabled: boolean) => {
    if (!issueId || pending) return;
    setError("");
    startTransition(async () => {
      try {
        let nextUrl: string | null = null;
        if (enabled) {
          nextUrl = (await enableIssueShare(issueId)).url;
        } else {
          await disableIssueShare(issueId);
        }
        setShareUrl(nextUrl);
        onShareUrlChange(nextUrl);
      } catch {
        setError(t("share.actionFailed"));
      }
    });
  };

  return (
    <div
      ref={panel}
      {...(floating
        ? { role: "dialog", "aria-label": t("share.menu"), tabIndex: -1 }
        : {})}
      className={floating ? `${styles.panel} ${styles.floating}` : styles.panel}
    >
      {onClose && (
        <div className={styles.header}>
          <strong>{t("share.menu")}</strong>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            icon={<Icon icon="lucide:x" width={16} aria-hidden="true" />}
            aria-label={t("actions.close")}
            onClick={onClose}
          />
        </div>
      )}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      <section className={styles.section}>
        <h3>{t("share.internalLink")}</h3>
        <CopyField
          value={internalUrl}
          copyLabel={t("share.copyInternal")}
          buttonText={t("share.copyButton")}
          copiedLabel={t("share.copiedButton")}
        />
        {onPeople && (
          <Button
            type="button"
            variant="outline"
            size="md"
            icon={<Icon icon="lucide:users" width={16} aria-hidden="true" />}
            onClick={onPeople}
          >
            {t("share.peopleAction")}
          </Button>
        )}
      </section>

      {issueId && (
        <section className={styles.publicSection}>
          <div className={styles.access}>
            <div className={styles.section}>
              <h3>{t("share.modalTitle")}</h3>
              <p>{t(shareUrl ? "share.publicActive" : "share.externalHint")}</p>
            </div>
            <Switch
              checked={shareUrl !== null}
              onChange={togglePublicLink}
              disabled={pending}
              label={t("share.publicToggle")}
              labelHidden
            />
          </div>
          {shareUrl && (
            <CopyField
              key={shareUrl}
              value={shareUrl}
              copyLabel={t("share.copyPublic")}
              buttonText={t("share.copyButton")}
              copiedLabel={t("share.copiedButton")}
            />
          )}
          <section
            className={styles.socialChannels}
            aria-label={t("share.socialChannels")}
          >
            {socialChannels.map(({ label, icon, url, parameter }) => {
              const content = (
                <>
                  <Icon icon={icon} width={18} aria-hidden="true" />
                  <span>{label}</span>
                </>
              );
              return shareUrl ? (
                <a
                  key={label}
                  href={`${url}?${new URLSearchParams({ [parameter]: shareUrl })}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={[
                    button.btn,
                    button.sm,
                    button.outline,
                    styles.channel,
                  ].join(" ")}
                >
                  {content}
                </a>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  key={label}
                  type="button"
                  className={styles.channel}
                  disabled
                >
                  {content}
                </Button>
              );
            })}
            {onEmail && (
              <Button
                variant="outline"
                size="sm"
                type="button"
                className={styles.channel}
                onClick={() => shareUrl && onEmail(shareUrl)}
                disabled={!shareUrl}
                icon={<Icon icon="lucide:mail" width={18} aria-hidden="true" />}
              >
                <span>{t("share.emailChannel")}</span>
              </Button>
            )}
          </section>
        </section>
      )}
    </div>
  );
}
