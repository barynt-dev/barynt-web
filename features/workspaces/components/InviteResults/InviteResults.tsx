"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/atoms/Button/Button";
import { CopyField } from "@/components/ui/atoms/CopyField/CopyField";
import type { InviteRow } from "@/features/workspaces/types";
import styles from "./inviteResults.module.scss";

interface Props {
  rows: InviteRow[];
  /** Opens the invite link step — offered on a row whose address can't be
   *  invited directly (`code: "unproven_email"`, BARY-248). Left out where
   *  the person may not manage invite links. */
  onSendInviteLink?: () => void;
}

/**
 * What became of each address after an email invite: added, invited (with
 * the link to copy until it's been passed on), or why not. An address that
 * belongs to an account which never confirmed it can't be invited directly;
 * its row offers the invite link instead.
 */
export function InviteResults({ rows, onSendInviteLink }: Props) {
  const t = useTranslations();

  return (
    <ul className={styles.list}>
      {rows.map((row) => (
        <li key={row.email} className={styles.row}>
          <div className={styles.head}>
            <Icon
              icon={
                "error" in row.result
                  ? "lucide:circle-alert"
                  : row.result.inviteUrl
                    ? "lucide:mail"
                    : "lucide:check"
              }
              width={14}
              className={
                "error" in row.result ? styles.iconError : styles.iconOk
              }
            />
            <span className={styles.email}>{row.email}</span>
          </div>
          {"error" in row.result ? (
            <>
              <p className={styles.error}>{row.result.error}</p>
              {row.result.code === "unproven_email" && onSendInviteLink && (
                <Button variant="outline" size="sm" onClick={onSendInviteLink}>
                  <Icon icon="lucide:link" width={14} />
                  {t("members.sendInviteLink")}
                </Button>
              )}
            </>
          ) : row.result.inviteUrl ? (
            <>
              <p className={styles.note}>
                {t(
                  row.result.mailSent
                    ? "members.inviteMailedShort"
                    : "members.inviteLinkOnlyShort",
                )}
              </p>
              <CopyField
                value={row.result.inviteUrl}
                copyLabel={t("members.inviteLinkCopy")}
                copiedLabel={t("members.inviteLinkCopied")}
              />
            </>
          ) : (
            <p className={styles.note}>{t("members.inviteAddedShort")}</p>
          )}
        </li>
      ))}
    </ul>
  );
}
