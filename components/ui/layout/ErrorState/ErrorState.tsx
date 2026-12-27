"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { Link } from "@/i18n/navigation";
import styles from "./errorState.module.scss";

interface ErrorStateProps {
  error: unknown;
  retry: () => void;
}

/**
 * What an `error.tsx` boundary shows (BARY-317): the error in words, a way
 * to try again and a way home — instead of Next's bare crash screen. Inside
 * the workspace it fills the content area and keeps the sidebar.
 *
 * Production errors from the server carry no message, only a `digest` that
 * matches the server log — shown so an admin can find it.
 */
export function ErrorState({ error, retry }: ErrorStateProps) {
  const t = useTranslations("errorPage");

  useEffect(() => {
    console.error(error);
  }, [error]);

  const digest =
    error && typeof error === "object" && "digest" in error
      ? String((error as { digest: unknown }).digest)
      : null;

  return (
    <main className={styles.page} role="alert">
      <span className={styles.icon}>
        <Icon icon="lucide:triangle-alert" width={26} />
      </span>
      <h1>{t("title")}</h1>
      <p>{t("description")}</p>
      {digest && <p className={styles.digest}>{t("reference", { digest })}</p>}
      <div className={styles.actions}>
        <Button
          variant="primary"
          icon={<Icon icon="lucide:rotate-ccw" width={16} />}
          onClick={retry}
        >
          {t("retry")}
        </Button>
        <Link href="/" className={styles.home}>
          {t("home")}
        </Link>
      </div>
    </main>
  );
}
