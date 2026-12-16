"use client";

import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { ModalFooter } from "@/components/ui/layout/Modal/components/ModalFooter";
import { ModalHeader } from "@/components/ui/layout/Modal/components/ModalHeader";
import { SheetHeader } from "@/components/ui/layout/Modal/components/SheetHeader";
import { Modal, ModalBody } from "@/components/ui/layout/Modal/Modal";
import { useSwipeToClose } from "@/lib/utils/useSwipeToClose";
import { FilterPicker } from "./FilterPicker";
import styles from "./workspaceWebhooks.module.scss";

interface Props {
  url: string;
  onlyMine: boolean;
  onSave: (onlyMine: boolean) => Promise<void>;
  close: () => void;
  /** A bottom sheet (phone) instead of a dialog. */
  sheet?: boolean;
}

/** "Change filter" for a personal webhook (BARY-266) — the same choice as
 *  at creation. */
export function EditFilterModal({
  url,
  onlyMine: initial,
  onSave,
  close,
  sheet,
}: Props) {
  const t = useTranslations();
  const [onlyMine, setOnlyMine] = useState(initial);
  const [isPending, startTransition] = useTransition();
  const bodyRef = useRef<HTMLDivElement>(null);
  const swipe = useSwipeToClose(close, bodyRef);

  const save = () =>
    startTransition(async () => {
      await onSave(onlyMine);
      close();
    });

  const Header = sheet ? SheetHeader : ModalHeader;

  return (
    <Modal
      variant={sheet ? "sheet" : "dialog"}
      style={sheet ? swipe.style : undefined}
      {...(sheet ? swipe.handlers : {})}
    >
      <Header
        title={t("webhooks.filterEditTitle")}
        onClose={close}
        closeLabel={t("actions.close")}
      />
      <ModalBody ref={bodyRef} className={styles.modalBody}>
        <code className={styles.modalUrl}>{url}</code>
        <FilterPicker
          onlyMine={onlyMine}
          onChange={setOnlyMine}
          disabled={isPending}
        />
      </ModalBody>
      <ModalFooter>
        {!sheet && (
          <Button variant="ghost" disabled={isPending} onClick={close}>
            {t("actions.cancel")}
          </Button>
        )}
        <Button
          variant="primary"
          disabled={isPending || onlyMine === initial}
          onClick={save}
        >
          {t("actions.save")}
        </Button>
      </ModalFooter>
    </Modal>
  );
}
