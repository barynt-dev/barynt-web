"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import type { InstallBrowser, InstallPlatform } from "../../platform";
import styles from "./installSteps.module.scss";

/**
 * The steps to put Barynt on the home screen by hand, for the system at
 * hand: Share → "Add to Home Screen" on iOS (no browser there offers an
 * install dialog), the browser menu on Android, the address bar elsewhere.
 * Shared by the install card and the install window.
 */
export function InstallSteps({
  platform,
  browser,
}: {
  platform: InstallPlatform;
  browser: InstallBrowser;
}) {
  const t = useTranslations("install");
  const bold = (chunks: React.ReactNode) => <b>{chunks}</b>;

  if (platform === "ios")
    return (
      <>
        <Steps
          steps={[
            <>
              {browser === "safari" ? t("iosShareSafari") : t("iosShareOther")}{" "}
              <Chip icon="lucide:share" label={t("share")} />
            </>,
            <>
              {t("iosChoose")}{" "}
              <Chip icon="lucide:square-plus" label={t("addToHome")} />
            </>,
            t.rich("iosConfirm", { b: bold }),
          ]}
        />
        <p className={styles.note}>
          {browser === "safari" && `${t("iosShareHint")} `}
          {t("iosSignIn")}
        </p>
      </>
    );

  if (platform === "android")
    return (
      <Steps
        steps={[
          <>
            {t("androidMenu")} <Chip icon="lucide:ellipsis-vertical" />
          </>,
          <>
            {t("androidChoose")} <Chip label={t("androidInstallApp")} />{" "}
            {t("or")} <Chip label={t("androidAddToHome")} />
          </>,
          t.rich("androidConfirm", { b: bold }),
        ]}
      />
    );

  return <p className={styles.note}>{t("desktop")}</p>;
}

function Steps({ steps }: { steps: React.ReactNode[] }) {
  return (
    <ol className={styles.steps}>
      {steps.map((step, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list
        <li key={index}>{step}</li>
      ))}
    </ol>
  );
}

function Chip({ icon, label }: { icon?: string; label?: string }) {
  return (
    <span className={styles.chip}>
      {icon && <Icon icon={icon} width={14} aria-hidden="true" />}
      {label}
    </span>
  );
}
