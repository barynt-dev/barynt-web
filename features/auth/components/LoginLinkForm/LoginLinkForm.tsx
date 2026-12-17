"use client";

import { Icon } from "@iconify/react";
import { signIn } from "next-auth/react";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { AuthCard } from "@/features/auth/components/AuthCard/AuthCard";
import { Link } from "@/i18n/navigation";
import styles from "./loginLinkForm.module.scss";

interface LoginLinkFormProps {
  token: string;
  /** The account the link belongs to (`peekLoginLink`), `null` when the
   *  link is unknown, expired or already used. */
  email: string | null;
  valid: boolean;
}

/**
 * `/login/link?token=…` (BARY-270): a sign-in link made on the server with
 * `barynt login-link`. Asks "Sign in as …?" and only redeems the token on
 * the click — a chat app fetching the URL for its preview must not use the
 * link up. The `login-link` credentials provider (`auth.ts`) checks and
 * deletes the token; a failure stays on this page with a plain message.
 */
export function LoginLinkForm({ token, email, valid }: LoginLinkFormProps) {
  const t = useTranslations("login");
  const [error, setError] = useState(valid ? "" : t("linkInvalid"));
  const [usable, setUsable] = useState(valid);
  const [isPending, startTransition] = useTransition();
  // A double click must not send the single-use token twice.
  const busy = useRef(false);

  const submit = () => {
    if (busy.current) return;
    busy.current = true;
    setError("");
    startTransition(async () => {
      const result = await signIn("login-link", { token, redirect: false });
      if (!result || result.error) {
        setError(t("linkInvalid"));
        setUsable(false);
        busy.current = false;
        return;
      }
      window.location.href = "/";
    });
  };

  return (
    <AuthCard
      title={t("linkTitle")}
      subtitle={usable && email ? t("linkSubtitle", { email }) : undefined}
      error={error}
      extra={
        <div className={styles.links}>
          <Link href="/login" className={styles.link}>
            {t("backToLogin")}
          </Link>
        </div>
      }
    >
      {usable ? (
        <Button
          type="button"
          variant="primary"
          size="lg"
          full
          disabled={isPending}
          icon={<Icon icon="lucide:log-in" width={16} />}
          onClick={submit}
        >
          {t("linkSubmit")}
        </Button>
      ) : (
        <p className={styles.hint}>
          {t.rich("linkNewHint", {
            cmd: (chunks) => <code>{chunks}</code>,
          })}
        </p>
      )}
    </AuthCard>
  );
}
