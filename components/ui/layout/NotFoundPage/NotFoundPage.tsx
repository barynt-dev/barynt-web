import { Icon } from "@iconify/react";
import { getTranslations } from "next-intl/server";
import { getPublicViewer } from "@/components/ui/layout/PublicPage/viewer";
import { Link } from "@/i18n/navigation";
import { PublicFooter } from "../PublicPage/PublicFooter";
import { PublicShell } from "../PublicPage/PublicShell";
import { BackButton } from "./BackButton";
import styles from "./notFoundPage.module.scss";

/**
 * Full-page 404 — rendered by `app/[locale]/not-found.tsx` for any URL that
 * matches no route. Stands alone rather than inside `AppShell`: `notFound()`
 * thrown from a layout (e.g. an unknown workspace/project) skips that
 * layout's own render, so there's no sidebar to sit next to anyway — "back"
 * and "home" cover getting out again.
 *
 * `home` always points at `/`: `app/[locale]/page.tsx` already resolves
 * signed-in vs. signed-out vs. no-workspace-yet, so this page doesn't need
 * to know which one applies.
 */
export async function NotFoundPage() {
  const t = await getTranslations("notFound");

  return (
    <PublicShell unavailable viewer={await getPublicViewer()}>
      <main className={styles.unavailable}>
        <svg
          className={styles.art}
          viewBox="0 0 206 114"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <ellipse
            cx="103"
            cy="58"
            rx="98"
            ry="38"
            strokeDasharray="2 6"
            opacity=".3"
            transform="rotate(-13 103 58)"
          />
          <g strokeWidth="5.5">
            <path d="M56 31L31 66H70M60 47V85M157 31L132 66H171M161 47V85" />
            <circle
              cx="100"
              cy="53"
              r="23"
              fill="var(--primary-container)"
              strokeWidth="4.5"
            />
            <path d="M116 70L130 86" strokeWidth="8" />
            <path d="M88 51Q89 43 97 41" strokeWidth="3" opacity=".7" />
          </g>
          <path d="M91 96L111 96" opacity=".3" />
          <path
            stroke="var(--secondary)"
            d="M24 24H34M29 19V29M182 86H190M186 82V90"
          />
          <path d="M174 18H180M177 15V21M43 97H49M46 94V100" />
        </svg>
        <h1>{t("title")}</h1>
        <p>{t("description")}</p>

        <div className={styles.actions}>
          <Link href="/" className={styles.primary}>
            <Icon icon="lucide:house" width={16} />
            {t("home")}
          </Link>
          <BackButton label={t("back")} />
        </div>
      </main>
      <PublicFooter />
    </PublicShell>
  );
}
