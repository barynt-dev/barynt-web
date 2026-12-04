"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import styles from "./issueMoreOptions.module.scss";

interface Props {
  children: React.ReactNode;
}

/** "More options": what a widget rarely needs, folded away under what it
 *  does need — the add panel and the settings window alike. */
export function IssueMoreOptions({ children }: Props) {
  const t = useTranslations("widgets");
  return (
    <details className={styles.more}>
      <summary className={styles.summary}>
        <Icon
          icon="lucide:chevron-right"
          width={15}
          className={styles.chevron}
          aria-hidden="true"
        />
        {t("moreOptions")}
      </summary>
      <div className={styles.body}>{children}</div>
    </details>
  );
}
