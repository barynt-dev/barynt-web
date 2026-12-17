"use client";

import { Icon } from "@iconify/react";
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
  /** Saves the filter. `null` = done, otherwise the error text to show. */
  onSave: (onlyMine: boolean) => Promise<string | null>;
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
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();
  const bodyRef = useRef<HTMLDivElement>(null);
  const swipe = useSwipeToClose(close, bodyRef);

  // Open until it's saved: a failure shows here, with the choice kept.
  const save = () =>
    startTransition(async () => {
      const failure = await onSave(onlyMine);
      if (failure) setError(failure);
      else close();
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
        {error && (
          <p className={styles.error} role="alert">
            <Icon icon="lucide:circle-alert" width={14} />
            {error}
          </p>
        )}
      </ModalBody>
      <ModalFooter>
        {!sheet && (
          <Button
            size={sheet ? "lg" : "md"}
            variant="ghost"
            disabled={isPending}
            onClick={close}
          >
            {t("actions.cancel")}
          </Button>
        )}
        <Button
          size={sheet ? "lg" : "md"}
          variant="primary"
          disabled={isPending || onlyMine === initial}
          onClick={save}
        >
          {isPending ? t("webhooks.saving") : t("actions.save")}
        </Button>
      </ModalFooter>
    </Modal>
  );
}
