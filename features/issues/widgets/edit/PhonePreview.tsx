import styles from "../../detail/issueDetail.module.scss";

/**
 * The phone's version of the view on a wide screen: the stacked body in a
 * frame as narrow as a phone. Its widgets answer to the frame's width
 * (container queries); only what follows the window's width doesn't.
 */
export function PhonePreview({ children }: { children: React.ReactNode }) {
  return (
    <div className={styles.phonePreview}>
      <div className={styles.phoneFrame}>{children}</div>
    </div>
  );
}
