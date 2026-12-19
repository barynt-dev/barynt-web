"use client";

import { Icon } from "@iconify/react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/ui/atoms/Avatar/Avatar";
import { Badge } from "@/components/ui/atoms/Badge/Badge";
import { Button } from "@/components/ui/atoms/Button/Button";
import buttonStyles from "@/components/ui/atoms/Button/button.module.scss";
import { Logo } from "@/components/ui/atoms/Logo/Logo";
import { logout } from "@/features/auth/actions";
import { Link, usePathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { fullName } from "@/lib/utils/string";
import { useMediaQuery } from "@/lib/utils/useMediaQuery";
import styles from "./publicShell.module.scss";
import type { PublicViewer } from "./viewer";

/**
 * Header + theme for the public issue page — the visitor's system theme by
 * default (`data-theme="system"`, which `styles/colors.scss` resolves with
 * `prefers-color-scheme`), with a toggle to the other one, independent of a
 * signed-in account's preference (there isn't one here; `data-theme`
 * normally lives on `<html>` and comes from `getMyPreferences()`). A
 * `data-theme` here on the wrapper works the same way — the same tokens, just
 * scoped locally to this subtree instead of the whole page.
 *
 * `.page` is itself a full-height flex column, so the footer and the "join
 * the discussion" box (part of `children`) stay at the bottom even when a
 * short issue doesn't fill the page — no floating up in the middle.
 */
export function PublicShell({
  children,
  viewer,
  unavailable = false,
}: {
  children: React.ReactNode;
  viewer: PublicViewer;
  unavailable?: boolean;
}) {
  const t = useTranslations();
  // `null` follows the system; a click picks the other one for this visit.
  const [chosen, setChosen] = useState<"light" | "dark" | null>(null);
  const systemLight = useMediaQuery("(prefers-color-scheme: light)");
  const theme = chosen ?? (systemLight ? "light" : "dark");

  const toggleLabel =
    theme === "light" ? t("share.themeDark") : t("share.themeLight");

  return (
    <div data-theme={chosen ?? "system"} className={styles.page}>
      <header className={styles.nav}>
        <div className={styles.brand}>
          <Link
            href="/"
            className={styles.home}
            aria-label={t("notFound.home")}
          >
            {/* Both, one hidden by CSS: the system theme is known before
              hydration there, not here. */}
            <Logo
              variant="horizontal"
              color="color"
              height={30}
              className={styles.logoLight}
            />
            <Logo
              variant="horizontal"
              color="white"
              height={30}
              className={styles.logoDark}
            />
          </Link>
          {!unavailable && (
            <Badge mono={false} className={styles.badge}>
              <Icon icon="lucide:globe-2" width={13} />
              {t("share.publicBadge")}
            </Badge>
          )}
        </div>
        <div className={styles.navActions}>
          <Button
            variant="ghost"
            size="md"
            icon={
              <Icon
                icon={theme === "light" ? "lucide:moon" : "lucide:sun"}
                width={17}
              />
            }
            aria-label={toggleLabel}
            title={toggleLabel}
            onClick={() => setChosen(theme === "light" ? "dark" : "light")}
          />
          {viewer ? (
            <AccountMenu viewer={viewer} />
          ) : (
            <>
              <Link
                href="/login"
                className={[
                  buttonStyles.btn,
                  buttonStyles.text,
                  buttonStyles.md,
                ].join(" ")}
              >
                {t("actions.signIn")}
              </Link>
              <Link
                href="/register"
                className={[
                  buttonStyles.btn,
                  buttonStyles.primary,
                  buttonStyles.md,
                ].join(" ")}
              >
                {t("share.signup")}
              </Link>
            </>
          )}
        </div>
      </header>

      {children}
    </div>
  );
}

export function LanguageLinks() {
  const t = useTranslations();
  const locale = useLocale();
  const pathname = usePathname();
  return (
    <nav className={styles.languages} aria-label={t("settings.language")}>
      <Icon icon="lucide:globe" width={16} aria-hidden="true" />
      {routing.locales.map((lang) => (
        <Link
          key={lang}
          href={pathname}
          locale={lang}
          lang={lang}
          hrefLang={lang}
          aria-current={lang === locale ? "page" : undefined}
          prefetch={false}
        >
          {lang === "de" ? "Deutsch" : "English"}
        </Link>
      ))}
    </nav>
  );
}

function AccountMenu({ viewer }: { viewer: NonNullable<PublicViewer> }) {
  const t = useTranslations();
  const ref = useRef<HTMLDetailsElement>(null);
  const name = fullName(viewer.person) || `@${viewer.person.handle}`;
  useEffect(() => {
    const menu = ref.current;
    if (!menu) return;
    function outside(e: Event) {
      if (menu && !menu.contains(e.target as Node)) menu.open = false;
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, []);
  return (
    <details
      className={styles.profile}
      ref={ref}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.currentTarget.open = false;
          e.currentTarget.querySelector("summary")?.focus();
        }
      }}
    >
      <summary aria-label={`${t("nav.account")} – ${name}`}>
        <Avatar avatar={viewer.person} size={30} />
        <span>{name}</span>
        <Icon icon="lucide:chevron-down" width={15} />
      </summary>
      <div className={styles.dropdown}>
        <strong>{name}</strong>
        <Link href="/">
          <Icon icon="lucide:layout-grid" width={16} />
          {t("share.toApp")}
        </Link>
        {viewer.workspaceId && (
          <Link href={`/${viewer.workspaceId}/account`}>
            <Icon icon="lucide:user" width={16} />
            {t("nav.account")}
          </Link>
        )}
        <form action={logout}>
          <button type="submit">
            <Icon icon="lucide:log-out" width={16} />
            {t("nav.signOut")}
          </button>
        </form>
      </div>
    </details>
  );
}
