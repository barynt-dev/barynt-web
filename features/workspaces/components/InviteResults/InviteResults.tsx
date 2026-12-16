"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { CopyField } from "@/components/ui/atoms/CopyField/CopyField";
import type { InviteRow } from "@/features/workspaces/types";
import styles from "./inviteResults.module.scss";

interface Props {
  rows: InviteRow[];
}

type RowState = "added" | "invited" | "error";

/** Whether a row's address can't be invited directly (BARY-248): the
 *  dialog then offers the invite link next to "Close". */
export function needsInviteLink(rows: InviteRow[] | null): boolean {
  return !!rows?.some(
    (row) => "error" in row.result && row.result.code === "unproven_email",
  );
}

function stateOf(row: InviteRow): RowState {
  if ("error" in row.result) return "error";
  return row.result.inviteUrl ? "invited" : "added";
}

const ICON: Record<RowState, string> = {
  added: "lucide:check",
  invited: "lucide:mail",
  error: "lucide:circle-alert",
};

const LABEL = {
  added: "members.resultAdded",
  invited: "members.resultInvited",
  error: "members.resultFailed",
} as const;

/**
 * What became of each address after an email invite, one tinted row each —
 * green for added, the accent for invited (with the link to copy until it's
 * been passed on), red with the reason for refused. An address that belongs
 * to an account which never confirmed it can't be invited directly; the
 * dialog's footer offers the invite link instead (`needsInviteLink`).
 */
export function InviteResults({ rows }: Props) {
  const t = useTranslations();

  return (
    <ul className={styles.list}>
      {rows.map((row) => {
        const state = stateOf(row);
        const { result } = row;
        return (
          <li key={row.email} className={styles.row} data-state={state}>
            <span className={styles.badge}>
              <Icon icon={ICON[state]} width={15} />
            </span>
            <div className={styles.body}>
              <div className={styles.line}>
                <span className={styles.email}>{row.email}</span>
                <span className={styles.status}>{t(LABEL[state])}</span>
              </div>
              {"error" in result ? (
                <p className={styles.detail}>{result.error}</p>
              ) : result.inviteUrl ? (
                <>
                  <p className={styles.detail}>
                    {t(
                      result.mailSent
                        ? "members.inviteMailedShort"
                        : "members.inviteLinkOnlyShort",
                    )}
                  </p>
                  <CopyField
                    value={result.inviteUrl}
                    copyLabel={t("members.inviteLinkCopy")}
                    copiedLabel={t("members.inviteLinkCopied")}
                  />
                </>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
