import { getLocale, getTranslations } from "next-intl/server";
import { LanguageLinks } from "./PublicShell";
import styles from "./publicShell.module.scss";
export async function PublicFooter() {
  const locale = await getLocale();
  const t = await getTranslations();
  const website =
    locale === "de" ? "https://barynt.dev/de/" : "https://barynt.dev/";
  const reportUrl = process.env.SHARE_REPORT_URL;
  // Never send the share token to the external site via the Referer header.
  return (
    <footer className={styles.footer}>
      <a href={website} rel="noreferrer">
        {t("share.footerMade")}
      </a>
      <nav className={styles.footerLinks} aria-label={t("share.footerNav")}>
        <a
          href={process.env.SHARE_IMPRINT_URL || `${website}impressum/`}
          rel="noreferrer"
        >
          {t("share.footerImprint")}
        </a>
        <a
          href={process.env.SHARE_PRIVACY_URL || `${website}privacy/`}
          rel="noreferrer"
        >
          {t("share.footerPrivacy")}
        </a>
        <a href={`${website}docs/`} rel="noreferrer">
          {t("share.footerDocs")}
        </a>
        {reportUrl && (
          <a href={reportUrl} rel="noreferrer">
            {t("share.footerReportAbuse")}
          </a>
        )}
      </nav>
      <LanguageLinks />
    </footer>
  );
}
