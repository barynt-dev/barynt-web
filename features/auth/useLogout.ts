"use client";

import { signOut } from "next-auth/react";
import { useLocale } from "next-intl";
import { useRef } from "react";
import { getPathname } from "@/i18n/navigation";
import { clearAllDrafts } from "@/lib/richtext/drafts";

// End the session via Auth.js's CSRF-protected POST. A full navigation
// discards the authenticated router cache and any pending workspace streams.
export function useLogout() {
  const locale = useLocale();
  const pending = useRef(false);
  return async () => {
    if (pending.current) return;
    pending.current = true;
    // Unsaved drafts stay with the tab otherwise (BARY-353).
    clearAllDrafts();
    try {
      await signOut({ redirectTo: getPathname({ locale, href: "/login" }) });
    } catch (error) {
      pending.current = false;
      throw error;
    }
  };
}
