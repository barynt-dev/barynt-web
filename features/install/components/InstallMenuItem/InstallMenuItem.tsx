"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/atoms/Button/Button";
import { useInstallState } from "../../installState";
import { useOpenInstall } from "../../useOpenInstall";
import styles from "./installMenuItem.module.scss";

/**
 * "Install app" in the user menu — the way back after the card was put
 * away. Shown wherever installing can be offered (`canOfferInstall`): a
 * phone or a tablet, or a desktop browser with its own install dialog;
 * never inside the installed app.
 */
export function InstallMenuItem({ onOpen }: { onOpen: () => void }) {
  const t = useTranslations("install");
  const state = useInstallState();
  const openInstall = useOpenInstall();

  if (!state.offer) return null;

  return (
    <Button
      variant="ghost"
      size="lg"
      full
      textAlign="left"
      className={styles.item}
      icon={<Icon icon="lucide:smartphone" height={16} />}
      onClick={() => {
        onOpen();
        openInstall();
      }}
    >
      {t("menuEntry")}
    </Button>
  );
}
