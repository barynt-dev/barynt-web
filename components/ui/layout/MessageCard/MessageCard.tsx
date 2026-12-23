import { Icon } from "@iconify/react";
import styles from "./messageCard.module.scss";

interface MessageCardProps {
  icon: string;
  title: string;
  text: string;
  /** Actions below the text — a link, a sign-out form. */
  children?: React.ReactNode;
}

/**
 * A full-page message on the sign-in page's stage: an icon, a title, a line
 * of text and what to do next. For dead ends a signed-in account can land
 * in (no workspace to enter) — not for errors (`ErrorState`) or a missing
 * page (`NotFoundPage`).
 */
export function MessageCard({ icon, title, text, children }: MessageCardProps) {
  return (
    <div className={styles.page}>
      <div className={styles.card}>
        <span className={styles.icon}>
          <Icon icon={icon} width={26} />
        </span>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.text}>{text}</p>
        {children}
      </div>
    </div>
  );
}
