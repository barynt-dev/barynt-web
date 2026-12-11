"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { RichText } from "@/components/ui/atoms/RichText/RichText";
import { Switch } from "@/components/ui/atoms/Switch/Switch";
import { ModalHeader } from "@/components/ui/layout/Modal/components/ModalHeader";
import { Modal, ModalBody } from "@/components/ui/layout/Modal/Modal";
import { useBehavior } from "@/features/account/components/useBehavior";
import type { PMDoc } from "@/lib/richtext/types";
import { loadReleaseNotes } from "../actions";
import { releaseKind } from "../kind";
import styles from "./releaseNotesModal.module.scss";

interface ReleaseNotesModalProps {
  /** Every version with notes, newest first. */
  versions: string[];
  /** The running version — marked in the list. */
  current: string;
  githubUrl: string;
  /** The person's setting: whether the window opens on its own after an
   *  update. Switched off from the footer. */
  autoOpen: boolean;
  close: () => void;
}

/**
 * The release notes window: the versions in a list on the left (a row of
 * chips on a phone), the open one on the right — its number and what kind
 * of update it was, then the notes, and a link to the full change list on
 * GitHub and the switch that stops it from opening on its own at the foot. The newest version opens first. Notes are fetched
 * when a version is first opened (`loadReleaseNotes`) and kept, so
 * switching back is instant.
 */
export function ReleaseNotesModal({
  versions,
  current,
  githubUrl,
  autoOpen,
  close,
}: ReleaseNotesModalProps) {
  const t = useTranslations("releases");
  const [behavior, setBehavior] = useBehavior({
    releaseNotesAutoOpen: autoOpen,
  });
  const [active, setActive] = useState(versions[0]);
  const [notes, setNotes] = useState<Record<string, PMDoc | null>>({});

  // Fetching from a server function — there's no server-side way to hand
  // over a version that is only opened later.
  useEffect(() => {
    if (!active || active in notes) return;
    let stale = false;
    loadReleaseNotes(active).then((doc) => {
      if (!stale) setNotes((prev) => ({ ...prev, [active]: doc }));
    });
    return () => {
      stale = true;
    };
  }, [active, notes]);

  const doc = notes[active];
  const kind = releaseKind(active);

  return (
    <Modal width={920} className={styles.modal}>
      <ModalHeader
        title={t("title")}
        leading={<Icon icon="lucide:sparkles" height={18} />}
        onClose={close}
        closeLabel={t("close")}
      />
      <div className={styles.layout}>
        <nav className={styles.versions} aria-label={t("versions")}>
          <span className={styles.versionsLabel}>{t("versions")}</span>
          {versions.map((v) => (
            <button
              key={v}
              type="button"
              className={styles.version}
              aria-current={v === active || undefined}
              data-kind={releaseKind(v)}
              onClick={() => setActive(v)}
            >
              <span className={styles.dot} aria-hidden="true" />
              <span className={styles.versionName}>v{v}</span>
              {v === current && (
                <span className={styles.current}>{t("current")}</span>
              )}
            </button>
          ))}
        </nav>
        <ModalBody className={styles.content}>
          <header className={styles.hero} data-kind={kind}>
            <span className={styles.kind}>
              <Icon icon={KIND_ICONS[kind]} height={13} aria-hidden="true" />
              {t(`kind_${kind}`)}
            </span>
            <h2 className={styles.heroVersion}>Barynt {active}</h2>
          </header>
          {doc ? (
            <RichText value={doc} className={styles.prose} />
          ) : active in notes ? (
            <p className={styles.status}>{t("empty")}</p>
          ) : (
            <div className={styles.skeleton} role="status">
              <span className={styles.srOnly}>{t("loading")}</span>
              <span />
              <span />
              <span />
              <span />
            </div>
          )}
        </ModalBody>
      </div>
      <div className={styles.footer}>
        <Switch
          checked={!behavior.releaseNotesAutoOpen}
          onChange={(off) => setBehavior({ releaseNotesAutoOpen: !off })}
          label={t("dontAutoOpen")}
        />
        <a
          className={styles.link}
          href={`${githubUrl}/releases/tag/v${active}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          <Icon icon="lucide:github" height={14} />
          <span>{t("allChanges")}</span>
          <Icon icon="lucide:arrow-up-right" height={13} />
        </a>
      </div>
    </Modal>
  );
}

const KIND_ICONS = {
  major: "lucide:rocket",
  minor: "lucide:sparkles",
  patch: "lucide:wrench",
} as const;
