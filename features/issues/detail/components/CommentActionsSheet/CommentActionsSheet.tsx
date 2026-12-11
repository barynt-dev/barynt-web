"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useRef } from "react";
import { SheetHeader } from "@/components/ui/layout/Modal/components/SheetHeader";
import { Modal, ModalBody } from "@/components/ui/layout/Modal/Modal";
import { useSwipeToClose } from "@/lib/utils/useSwipeToClose";
import styles from "./commentActionsSheet.module.scss";

/** The reactions one tap away, as in the reaction picker. */
const QUICK_REACTIONS = ["👍", "❤️", "😄", "🎉", "👀", "🚀"];

interface Props {
  /** Whose comment it is — the sheet's title. */
  author: string;
  /** What it says, shortened: which comment the sheet is about. */
  preview: string;
  canEdit: boolean;
  canDelete: boolean;
  /** The ones the viewer has given already, marked. */
  mine: string[];
  onReact: (emoji: string) => void;
  /** More than the quick ones: the full picker. */
  onMoreReactions: () => void;
  onReply: () => void;
  onEdit: () => void;
  onCopyLink: () => void;
  onDelete: () => void;
  close: () => void;
}

/**
 * Everything one can do with a comment, from below — what a long press or
 * "⋯" opens on a phone or tablet, where there is no hover and a popover's
 * rows are too small to hit.
 */
export function CommentActionsSheet({
  author,
  preview,
  canEdit,
  canDelete,
  mine,
  onReact,
  onMoreReactions,
  onReply,
  onEdit,
  onCopyLink,
  onDelete,
  close,
}: Props) {
  const t = useTranslations();
  const bodyRef = useRef<HTMLDivElement>(null);
  const swipe = useSwipeToClose(close, bodyRef);
  /** Runs the action and closes the sheet. */
  const act = (action: () => void) => () => {
    close();
    action();
  };

  return (
    <Modal variant="sheet" style={swipe.style} {...swipe.handlers}>
      <SheetHeader
        caption={author}
        title={preview}
        onClose={close}
        closeLabel={t("actions.close")}
      />
      <ModalBody ref={bodyRef} className={styles.body}>
        <div className={styles.reactions}>
          {QUICK_REACTIONS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              className={styles.reaction}
              aria-pressed={mine.includes(emoji)}
              onClick={act(() => onReact(emoji))}
            >
              {emoji}
            </button>
          ))}
          <button
            type="button"
            className={styles.reaction}
            aria-label={t("comments.addReaction")}
            onClick={act(onMoreReactions)}
          >
            <Icon icon="lucide:smile-plus" width={20} />
          </button>
        </div>
        <Row
          icon="lucide:reply"
          label={t("comments.reply")}
          onClick={act(onReply)}
        />
        {canEdit && (
          <Row
            icon="lucide:pencil"
            label={t("actions.edit")}
            onClick={act(onEdit)}
          />
        )}
        <Row
          icon="lucide:link"
          label={t("actions.copyLink")}
          onClick={act(onCopyLink)}
        />
        {canDelete && (
          <Row
            icon="lucide:trash-2"
            label={t("actions.delete")}
            danger
            onClick={act(onDelete)}
          />
        )}
      </ModalBody>
    </Modal>
  );
}

function Row({
  icon,
  label,
  danger,
  onClick,
}: {
  icon: string;
  label: string;
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={styles.row}
      data-danger={danger || undefined}
      onClick={onClick}
    >
      <Icon icon={icon} width={20} aria-hidden="true" />
      {label}
    </button>
  );
}
