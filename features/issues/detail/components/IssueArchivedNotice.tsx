"use client";

import { Icon } from "@iconify/react";
import { useFormatter, useTranslations } from "next-intl";
import { Button } from "@/components/ui/atoms/Button/Button";
import type { IssueDetail } from "@/types";
import type { IssueMenu } from "../useIssueMenu";
import styles from "./issueArchivedNotice.module.scss";

/**
 * Above an archived issue: it is out of every list — said once, with the
 * way back (the same command as in the "More" menu).
 */
export function IssueArchivedNotice({
  issue,
  pick,
}: {
  issue: IssueDetail;
  pick: IssueMenu["pick"];
}) {
  const t = useTranslations("issueMenu");
  const format = useFormatter();
  if (!issue.archivedAt) return null;
  return (
    <div role="status" className={styles.notice} data-issue-archived>
      <Icon icon="lucide:archive" width={15} aria-hidden="true" />
      <span className={styles.text}>
        {t("archivedNotice", {
          date: format.dateTime(new Date(issue.archivedAt), {
            dateStyle: "medium",
          }),
        })}
      </span>
      {issue.access.canEdit && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-print-hide
          icon={
            <Icon icon="lucide:archive-restore" width={14} aria-hidden="true" />
          }
          onClick={() => pick("unarchive")}
        >
          {t("unarchive")}
        </Button>
      )}
    </div>
  );
}
