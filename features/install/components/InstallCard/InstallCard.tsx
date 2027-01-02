"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "@/i18n/navigation";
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
 * into the steps, and in Safari an arrow points at the button to start
 * from: "⋯" at the bottom right from iOS 26 on, Share at the bottom before,
 * Share at the top on an iPad. The cross puts it away for good in
 * this browser; the user menu keeps "Install app" for later.
 */
export function InstallCard() {
  const t = useTranslations("install");
  const tc = useTranslations();
  const state = useInstallState();
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const closeRef = useRef<HTMLButtonElement>(null);
  const panelOpen = open && !state.hasPrompt;

  // The opened panel acts like a small dialog (BARY-353): focus moves into
  // it, Escape closes it.
  useEffect(() => {
    if (!panelOpen) return;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [panelOpen]);

  // Only over the overviews (dashboards, lists, boards): on an issue it
  // would cover the comments.
  if (!state.nudge || !isNudgePage(pathname)) return null;

  // Where the first button sits ("bar"/"more" on an iPhone, "top" on an
  // iPad); none in another browser or inside another app.
  const arrow =
    state.platform === "ios" && !state.inApp && state.shareSpot !== "browser"
      ? state.shareSpot
      : null;

  if (panelOpen)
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
          role="dialog"
          aria-modal="true"
          aria-label={t("title")}
          data-install-card
          data-open
          data-arrow={arrow ?? undefined}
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
            <div className={styles.text}>
              <strong>{t("title")}</strong>
              <span>{t("cardText")}</span>
            </div>
            <button
              ref={closeRef}
              type="button"
              className={styles.close}
              aria-label={tc("actions.close")}
              onClick={() => setOpen(false)}
            >
              <Icon icon="lucide:x" width={18} />
            </button>
          </div>
          <InstallSteps state={state} />
        </section>
        {arrow && (
          <Icon
            icon={arrow === "top" ? "lucide:arrow-up" : "lucide:arrow-down"}
            width={26}
            className={styles.arrow}
            data-spot={arrow}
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
