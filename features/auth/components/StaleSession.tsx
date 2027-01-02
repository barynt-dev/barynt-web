"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { logout } from "@/features/auth/actions";
import { clearAllDrafts } from "@/lib/richtext/drafts";

// Rendered when the session's account no longer exists or is deactivated. Submit the
// normal POST action, with a manual fallback before hydration.
export function StaleSession() {
  const t = useTranslations();
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    clearAllDrafts();
    form.current?.requestSubmit();
  }, []);
  return (
    <form ref={form} action={logout}>
      <button type="submit">{t("nav.signOut")}</button>
    </form>
  );
}
