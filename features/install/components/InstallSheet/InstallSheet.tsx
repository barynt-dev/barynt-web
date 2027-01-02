"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { ModalHeader } from "@/components/ui/layout/Modal/components/ModalHeader";
import { SheetHeader } from "@/components/ui/layout/Modal/components/SheetHeader";
import { Modal, ModalBody } from "@/components/ui/layout/Modal/Modal";
import { useSwipeToClose } from "@/lib/utils/useSwipeToClose";
import { promptInstall, useInstallState } from "../../installState";
import type { InstallBrowser, InstallPlatform } from "../../platform";
import { InstallSteps } from "../InstallSteps/InstallSteps";
import styles from "./installSheet.module.scss";

const BROWSER_NAMES: Record<InstallBrowser, string | null> = {
  safari: "Safari",
  chrome: "Chrome",
  firefox: "Firefox",
  edge: "Edge",
  samsung: "Samsung Internet",
  other: null,
};

const SYSTEM_NAMES: Record<InstallPlatform, string | null> = {
  ios: "iOS",
  android: "Android",
  other: null,
};

/**
 * How to put Barynt on the home screen, for the device at hand: the
 * browser's own install dialog behind one button where it has one
 * (Chromium), otherwise the steps — Share → "Add to Home Screen" on iOS,
 * the browser menu on Android. A bottom sheet on a phone, a dialog above.
 */
export function InstallSheet({
  close,
  sheet,
}: {
  close: () => void;
  sheet: boolean;
}) {
  const t = useTranslations("install");
  const tc = useTranslations();
  const state = useInstallState();
  const bodyRef = useRef<HTMLDivElement>(null);
  const swipe = useSwipeToClose(close, bodyRef);
  const [pending, setPending] = useState(false);

  const caption = [SYSTEM_NAMES[state.platform], BROWSER_NAMES[state.browser]]
    .filter(Boolean)
    .join(" · ");

  const install = async () => {
    setPending(true);
    const accepted = await promptInstall();
    setPending(false);
    if (accepted) close();
  };

  return (
    <Modal
      variant={sheet ? "sheet" : "dialog"}
      compact={!sheet}
      style={sheet ? swipe.style : undefined}
      {...(sheet ? swipe.handlers : {})}
    >
      {sheet ? (
        <SheetHeader
          caption={caption || undefined}
          title={t("title")}
          onClose={close}
          closeLabel={tc("actions.close")}
        />
      ) : (
        <ModalHeader
          title={t("title")}
          onClose={close}
          closeLabel={tc("actions.close")}
        />
      )}
      <ModalBody ref={bodyRef} className={styles.body}>
        {/* The pitch goes with the one-tap button; where the window is a
            how-to (iOS, a browser without a dialog), the steps alone. */}
        {(state.hasPrompt || state.standalone) && (
          <div className={styles.app}>
            {/* biome-ignore lint/performance/noImgElement: a static icon from public/ */}
            <img
              src="/icons/icon-192.png"
              alt=""
              width={48}
              height={48}
              className={styles.appIcon}
            />
            <ul className={styles.perks}>
              <li>{t("perkFullscreen")}</li>
              <li>{t("perkIcon")}</li>
            </ul>
          </div>
        )}

        {state.standalone ? (
          <p className={styles.done} role="status">
            <Icon icon="lucide:circle-check" width={18} aria-hidden="true" />
            {t("installed")}
          </p>
        ) : state.hasPrompt ? (
          <>
            <Button
              variant="primary"
              size="lg"
              full
              icon={<Icon icon="lucide:square-plus" width={18} />}
              onClick={install}
              disabled={pending}
            >
              {t("installButton")}
            </Button>
            <p className={styles.note}>{t("promptNote")}</p>
          </>
        ) : (
          <InstallSteps platform={state.platform} browser={state.browser} />
        )}
      </ModalBody>
    </Modal>
  );
}
