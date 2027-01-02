"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { usePathname } from "@/i18n/navigation";
import { PHONE_QUERY, useMediaQuery } from "@/lib/utils/useMediaQuery";
import {
  dismissInstallNudge,
  promptInstall,
  useInstallState,
} from "../../installState";
import { isNudgePage } from "../../platform";
import { InstallSteps } from "../InstallSteps/InstallSteps";
import styles from "./installCard.module.scss";

/**
 * The invitation to install Barynt, floating at the bottom of a phone or a
 * tablet from the second visit on (`shouldNudge`), on dashboards, lists and
 * boards only (`isNudgePage`). Where the browser offers
 * its own install dialog (Chromium on Android), "Install" opens it straight
 * away. Everywhere else — iOS above all, which has none — the card opens
 * into the steps, and on an iPhone in Safari an arrow points down at the
 * toolbar the Share button lives in. The cross puts it away for good in
 * this browser; the user menu keeps "Install app" for later.
 */
export function InstallCard() {
  const t = useTranslations("install");
  const tc = useTranslations();
  const state = useInstallState();
  const isPhone = useMediaQuery(PHONE_QUERY);
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  // Only over the overviews (dashboards, lists, boards): on an issue it
  // would cover the comments.
  if (!state.nudge || !isNudgePage(pathname)) return null;

  const pointDown =
    state.platform === "ios" && state.browser === "safari" && isPhone;

  if (open && !state.hasPrompt)
    return (
      <>
        <button
          type="button"
          className={styles.scrim}
          aria-label={tc("actions.close")}
          onClick={() => setOpen(false)}
        />
        <section
          className={styles.panel}
          aria-label={t("title")}
          data-install-card
          data-open
          data-arrow={pointDown || undefined}
        >
          <div className={styles.panelHead}>
            {/* biome-ignore lint/performance/noImgElement: a static icon from public/ */}
            <img
              src="/icons/icon-192.png"
              alt=""
              width={36}
              height={36}
              className={styles.appIcon}
            />
            <strong className={styles.panelTitle}>
              {state.platform === "ios" ? t("addToHome") : t("title")}
            </strong>
            <button
              type="button"
              className={styles.close}
              aria-label={tc("actions.close")}
              onClick={() => setOpen(false)}
            >
              <Icon icon="lucide:x" width={18} />
            </button>
          </div>
          <InstallSteps platform={state.platform} browser={state.browser} />
        </section>
        {pointDown && (
          <Icon
            icon="lucide:arrow-down"
            width={26}
            className={styles.arrow}
            aria-hidden="true"
          />
        )}
      </>
    );

  const action = state.hasPrompt
    ? () => void promptInstall()
    : () => setOpen(true);

  return (
    <section className={styles.card} aria-label={t("title")} data-install-card>
      {/* biome-ignore lint/performance/noImgElement: a static icon from public/ */}
      <img
        src="/icons/icon-192.png"
        alt=""
        width={44}
        height={44}
        className={styles.appIcon}
      />
      <div className={styles.text}>
        <strong>{t("title")}</strong>
        <span>{t("cardText")}</span>
      </div>
      <button type="button" className={styles.action} onClick={action}>
        {state.hasPrompt ? t("installShort") : t("howTo")}
      </button>
      <button
        type="button"
        className={styles.dismiss}
        aria-label={tc("actions.dismiss")}
        onClick={dismissInstallNudge}
      >
        <Icon icon="lucide:x" width={14} />
      </button>
    </section>
  );
}
