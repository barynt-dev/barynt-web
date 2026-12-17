"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { CopyField } from "@/components/ui/atoms/CopyField/CopyField";
import styles from "./workspaceWebhooks.module.scss";

/** The signing secret of a webhook just created — shown this once, on the
 *  page rather than in the dialog, so closing the dialog doesn't lose it. */
export function SecretReveal({
  secret,
  onClose,
}: {
  secret: string;
  onClose: () => void;
}) {
  const t = useTranslations();
  const titleRef = useRef<HTMLHeadingElement>(null);
  // The dialog just closed: bring the one-time secret into view and put the
  // focus on its heading, so it isn't missed — by eye or screen reader. The
  // value itself isn't announced.
  useEffect(() => {
    const title = titleRef.current;
    if (!title) return;
    title.scrollIntoView({ block: "nearest", behavior: "smooth" });
    title.focus({ preventScroll: true });
  }, []);
  return (
    <section className={styles.reveal} aria-labelledby="webhook-secret-title">
      <h2
        id="webhook-secret-title"
        ref={titleRef}
        tabIndex={-1}
        className={styles.revealTitle}
      >
        <Icon icon="lucide:key-round" width={16} aria-hidden />
        {t("webhooks.createdTitle")}
      </h2>
      <p className={styles.revealDesc}>{t("webhooks.createdDesc")}</p>
      <CopyField
        value={secret}
        copyLabel={t("apiKeys.copyLabel")}
        copiedLabel={t("apiKeys.copiedLabel")}
        failedLabel={t("webhooks.copyFailed")}
      />
      <div className={styles.actions}>
        <Button variant="text" onClick={onClose}>
          {t("actions.close")}
        </Button>
      </div>
    </section>
  );
}
