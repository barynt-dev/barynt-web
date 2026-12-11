"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Badge } from "@/components/ui/atoms/Badge/Badge";
import { Button } from "@/components/ui/atoms/Button/Button";
import buttonStyles from "@/components/ui/atoms/Button/button.module.scss";
import { Logo } from "@/components/ui/atoms/Logo/Logo";
import { Link } from "@/i18n/navigation";
import { useMediaQuery } from "@/lib/utils/useMediaQuery";
import styles from "./shareThemeShell.module.scss";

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
export function ShareThemeShell({ children }: { children: React.ReactNode }) {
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
          {/* Both, one hidden by CSS: the system theme is known before
              hydration there, not here. */}
          <Logo
            variant="horizontal"
            color="color"
            height={20}
            className={styles.logoLight}
          />
          <Logo
            variant="horizontal"
            color="white"
            height={20}
            className={styles.logoDark}
          />
          <Badge mono={false} className={styles.badge}>
            <Icon icon="lucide:globe-2" width={13} />
            {t("share.publicBadge")}
          </Badge>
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
        </div>
      </header>

      {children}
    </div>
  );
}
