"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import type { InstallBrowser, InstallPlatform } from "../../platform";
import styles from "./installSteps.module.scss";

interface Step {
  /** A few words and the button to look for, as a chip. */
  main: React.ReactNode;
  /** A hint in small print: where the button may hide. */
  sub?: string;
}

/**
 * The steps to put Barynt on the home screen by hand, for the system at
 * hand: Share → "Add to Home Screen" on iOS (no browser there offers an
 * install dialog), the browser menu on Android, the address bar elsewhere.
 * Kept short on purpose — one line per step, the button to tap as a chip,
 * anything else in small print. Shared by the card and the window.
 */
export function InstallSteps({
  platform,
  browser,
}: {
  platform: InstallPlatform;
  browser: InstallBrowser;
}) {
  const t = useTranslations("install");

  if (platform === "ios")
    return (
      <>
        <Steps
          steps={[
            {
              main: (
                <>
                  {t("stepTap")} <Chip icon="lucide:share" label={t("share")} />
                </>
              ),
              sub:
                browser === "safari" ? t("iosShareSafari") : t("iosShareOther"),
            },
            {
              main: (
                <>
                  {t("stepChoose")}{" "}
                  <Chip icon="lucide:square-plus" label={t("addToHome")} />
                </>
              ),
            },
            {
              main: (
                <>
                  {t("stepConfirm")} <Chip label={t("iosAdd")} />
                </>
              ),
            },
          ]}
        />
        <p className={styles.note}>
          <Icon icon="lucide:info" width={14} aria-hidden="true" />
          {t("iosSignIn")}
        </p>
      </>
    );

  if (platform === "android")
    return (
      <Steps
        steps={[
          {
            main: (
              <>
                {t("stepOpenMenu")} <Chip icon="lucide:ellipsis-vertical" />
              </>
            ),
          },
          {
            main: (
              <>
                {t("stepChoose")} <Chip label={t("androidInstallApp")} />
              </>
            ),
            sub: t("androidOr"),
          },
          {
            main: (
              <>
                {t("stepConfirm")} <Chip label={t("androidInstall")} />
              </>
            ),
          },
        ]}
      />
    );

  return <p className={styles.note}>{t("desktop")}</p>;
}

function Steps({ steps }: { steps: Step[] }) {
  return (
    <ol className={styles.steps}>
      {steps.map((step, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list
        <li key={index}>
          <span className={styles.main}>{step.main}</span>
          {step.sub && <span className={styles.sub}>{step.sub}</span>}
        </li>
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
