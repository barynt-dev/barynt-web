"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { CopyField } from "@/components/ui/atoms/CopyField/CopyField";
import type { InviteRow } from "@/features/workspaces/types";
import styles from "./inviteResults.module.scss";

interface Props {
  rows: InviteRow[];
}

/** Whether a row's address can't be invited directly (BARY-248): the
 *  dialog then offers the invite link next to "Close". */
export function needsInviteLink(rows: InviteRow[] | null): boolean {
  return !!rows?.some(
    (row) => "error" in row.result && row.result.code === "unproven_email",
  );
}

/**
 * What became of each address after an email invite: added, invited (with
 * the link to copy until it's been passed on), or why not. An address that
 * belongs to an account which never confirmed it can't be invited directly;
 * the dialog's footer offers the invite link instead (`needsInviteLink`).
 */
export function InviteResults({ rows }: Props) {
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
            <p className={styles.error}>{row.result.error}</p>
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
