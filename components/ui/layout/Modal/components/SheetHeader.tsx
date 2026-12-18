import { Icon } from "@iconify/react";
import { Button } from "@/components/ui/atoms/Button/Button";
import styles from "./sheetHeader.module.scss";

interface SheetHeaderProps {
  title: React.ReactNode;
  /** Small line above the title — an issue's key, say. */
  caption?: React.ReactNode;
  /** Back button on the left — for a sheet with a second view. */
  onBack?: () => void;
  backLabel?: string;
  /** Text button before the close button — "Reset", say. */
  action?: {
    label: string;
    onClick: () => void;
    disabled?: boolean;
    /** Longer wording for screen readers, when `label` is short. */
    ariaLabel?: string;
    /** Its color — tertiary unless said otherwise. */
    tone?: "tertiary" | "secondary";
  };
  onClose: () => void;
  /** Accessible label for the close button — please pass this localized. */
  closeLabel: string;
}

/**
 * The bar at the top of a bottom sheet (`Modal variant="sheet"`): an optional
 * back button on the left, what the sheet is about in the middle, an
 * optional text action and the close button on the far right. Buttons are touch-sized, and the bar is where a
 * downward drag starts the swipe-to-close (`touch-action: none`,
 * `useSwipeToClose`).
 */
export function SheetHeader({
  title,
  caption,
  onBack,
  backLabel,
  action,
  onClose,
  closeLabel,
}: SheetHeaderProps) {
  return (
    <div className={styles.head}>
      {onBack && (
        <Button
          variant="ghost"
          size="lg"
          type="button"
          className={styles.iconButton}
          aria-label={backLabel}
          onClick={onBack}
          icon={<Icon icon="lucide:chevron-left" width={22} />}
        />
      )}
      <div className={styles.text}>
        {caption && <span className={styles.caption}>{caption}</span>}
        <p className={styles.title}>{title}</p>
      </div>
      {action && (
        <Button
          variant="text"
          size="md"
          type="button"
          className={styles.action}
          data-tone={action.tone}
          aria-label={action.ariaLabel}
          disabled={action.disabled}
          onClick={action.onClick}
        >
          {action.label}
        </Button>
      )}
      <Button
        variant="ghost"
        size="lg"
        type="button"
        className={styles.iconButton}
        aria-label={closeLabel}
        onClick={onClose}
        icon={<Icon icon="lucide:x" width={22} />}
      />
    </div>
  );
}
