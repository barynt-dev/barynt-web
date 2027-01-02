"use client";

import { useTranslations } from "next-intl";
import { useModal } from "@/lib/context";
import { PHONE_QUERY, useMediaQuery } from "@/lib/utils/useMediaQuery";
import { InstallSheet } from "./components/InstallSheet/InstallSheet";

/**
 * Opens the install window: a bottom sheet on a phone, a dialog from a
 * tablet up. Shared by the banner and the user menu entry.
 */
export function useOpenInstall() {
  const { openModal } = useModal();
  const isPhone = useMediaQuery(PHONE_QUERY);
  const t = useTranslations("install");

  return () =>
    openModal(
      ({ close }) => <InstallSheet close={close} sheet={isPhone} />,
      isPhone
        ? { placement: "bottom", label: t("title") }
        : { label: t("title") },
    );
}
