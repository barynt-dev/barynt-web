"use client";

import { useTranslations } from "next-intl";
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
  return (
    <div className={styles.reveal}>
      <p className={styles.revealTitle}>{t("webhooks.createdTitle")}</p>
      <p className={styles.revealDesc}>{t("webhooks.createdDesc")}</p>
      <CopyField
        value={secret}
        copyLabel={t("apiKeys.copyLabel")}
        copiedLabel={t("apiKeys.copiedLabel")}
      />
      <div className={styles.actions}>
        <Button variant="text" onClick={onClose}>
          {t("actions.close")}
        </Button>
      </div>
    </div>
  );
}
