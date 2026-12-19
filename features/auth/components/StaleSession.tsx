"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { logout } from "@/features/auth/actions";

// Only rendered when the session's account no longer exists. Submit the
// normal POST action, with a manual fallback before hydration.
export function StaleSession() {
  const t = useTranslations();
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    form.current?.requestSubmit();
  }, []);
  return (
    <form ref={form} action={logout}>
      <button type="submit">{t("nav.signOut")}</button>
    </form>
  );
}
