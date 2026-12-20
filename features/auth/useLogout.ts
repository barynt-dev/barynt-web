"use client";

import { signOut } from "next-auth/react";
import { useLocale } from "next-intl";
import { useRef } from "react";
import { getPathname } from "@/i18n/navigation";

// End the session via Auth.js's CSRF-protected POST. A full navigation
// discards the authenticated router cache and any pending workspace streams.
export function useLogout() {
  const locale = useLocale();
  const pending = useRef(false);
  return async () => {
    if (pending.current) return;
    pending.current = true;
    try {
      await signOut({ redirectTo: getPathname({ locale, href: "/login" }) });
    } catch (error) {
      pending.current = false;
      throw error;
    }
  };
}
