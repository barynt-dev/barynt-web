"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { useModal } from "@/lib/context";
import { usePreferences } from "@/lib/preferences/PreferencesContext";
import { markReleaseSeen } from "../actions";
import { ReleaseNotesModal } from "./ReleaseNotesModal";

interface ReleaseNotesLineProps {
  version: string;
  /** Versions with release notes, newest first. */
  versions: string[];
  githubUrl: string;
  /** The running version is new to this browser — open on its own, once. */
  autoOpen: boolean;
  className?: string;
}

/**
 * The release notes button (an icon) in the footer under the user card: a click opens
 * the release notes. After an update the window opens by itself the first time the app is
 * loaded (only for an update with news, and only while the person's
 * setting allows it), and not again — opening it, either way, marks the running version as
 * seen (`markReleaseSeen`, a cookie).
 */
export function ReleaseNotesLine({
  version,
  versions,
  githubUrl,
  autoOpen,
  className,
}: ReleaseNotesLineProps) {
  const t = useTranslations("releases");
  const { openModal } = useModal();
  const { releaseNotesAutoOpen } = usePreferences();
  const opened = useRef(false);

  const open = () => {
    openModal(
      ({ close }) => (
        <ReleaseNotesModal
          versions={versions}
          current={version}
          githubUrl={githubUrl}
          autoOpen={releaseNotesAutoOpen}
          close={close}
        />
      ),
      { label: t("title"), width: 760 },
    );
    void markReleaseSeen();
  };

  // Once per page load, and only for a version this browser hasn't seen — the
  // cookie set by `open()` keeps it from coming back on the next load.
  // biome-ignore lint/correctness/useExhaustiveDependencies: opens once on mount
  useEffect(() => {
    if (autoOpen && !opened.current) {
      opened.current = true;
      open();
    }
  }, []);

  return (
    <Button
      variant="ghost"
      size="sm"
      type="button"
      className={className}
      onClick={open}
      title={t("open")}
      aria-label={t("open")}
      icon={<Icon icon="lucide:scroll-text" height={14} aria-hidden="true" />}
    />
  );
}
