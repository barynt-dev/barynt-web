"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { NativeSelect } from "@/components/ui/atoms/NativeSelect/NativeSelect";
import { ModalFooter } from "@/components/ui/layout/Modal/components/ModalFooter";
import { ModalHeader } from "@/components/ui/layout/Modal/components/ModalHeader";
import { SheetHeader } from "@/components/ui/layout/Modal/components/SheetHeader";
import { Modal, ModalBody } from "@/components/ui/layout/Modal/Modal";
import type { WorkflowResult } from "@/features/workflow/types";
import styles from "./deleteWorkflowValueModal.module.scss";

export interface DeleteWorkflowValueModalProps {
  name: string;
  issueCount: number;
  /** Where its issues can go: every other value of the same kind. */
  targets: { value: string; label: string }[];
  /** Deletes, moving the issues to the chosen target. */
  remove: (target: string) => Promise<WorkflowResult>;
  onDone: () => void;
  close: () => void;
  sheet?: boolean;
}

/**
 * Deleting a status, priority or type that issues still use (BARY-282):
 * they have to go somewhere first. The chosen value takes them over, and
 * the saved filters that named the old one.
 */
export function DeleteWorkflowValueModal({
  name,
  issueCount,
  targets,
  remove,
  onDone,
  close,
  sheet,
}: DeleteWorkflowValueModalProps) {
  const t = useTranslations("workflow");
  const tActions = useTranslations("actions");
  const [target, setTarget] = useState(targets[0]?.value ?? "");
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();

  const submit = () =>
    startTransition(async () => {
      try {
        const result = await remove(target);
        if ("error" in result) {
          setError(t(`errors.${result.error}`));
          return;
        }
        onDone();
        close();
      } catch {
        setError(t("errors.failed"));
      }
    });

  const title = t("deleteTitle", { name });
  return (
    <Modal width={460} variant={sheet ? "sheet" : "dialog"}>
      {sheet ? (
        <SheetHeader
          title={title}
          onClose={close}
          closeLabel={tActions("cancel")}
        />
      ) : (
        <ModalHeader
          title={title}
          onClose={close}
          closeLabel={tActions("cancel")}
        />
      )}
      <ModalBody>
        <div className={styles.body}>
          <p className={styles.desc}>
            {t("deleteMoveDesc", { count: issueCount, name })}
          </p>
          <div className={styles.field}>
            <span className={styles.fieldLabel}>{t("moveTo")}</span>
            <NativeSelect
              label={t("moveTo")}
              value={target}
              onChange={setTarget}
              items={targets}
            />
          </div>
          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}
        </div>
      </ModalBody>
      <ModalFooter>
        {!sheet && (
          <Button variant="ghost" disabled={isPending} onClick={close}>
            {tActions("cancel")}
          </Button>
        )}
        <Button
          variant="primary"
          className={styles.danger}
          disabled={!target || isPending}
          onClick={submit}
        >
          {t("deleteAndMove")}
        </Button>
      </ModalFooter>
    </Modal>
  );
}
