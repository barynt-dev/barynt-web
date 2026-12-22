"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { ModalFooter } from "@/components/ui/layout/Modal/components/ModalFooter";
import { ModalHeader } from "@/components/ui/layout/Modal/components/ModalHeader";
import { SheetHeader } from "@/components/ui/layout/Modal/components/SheetHeader";
import { Modal, ModalBody } from "@/components/ui/layout/Modal/Modal";
import type { WorkflowResult } from "@/features/workflow/types";
import styles from "./workflowRules.module.scss";

interface Option {
  value: string;
  label: string;
  icon?: string;
  color?: string;
}

/**
 * The choice a block needs (BARY-285): which statuses, roles or fields. The
 * same window adds a block and edits one; nothing picked removes it.
 */
export function RuleConfigModal({
  title,
  description,
  label,
  options,
  initial,
  submitLabel,
  save,
  onDone,
  close,
  sheet,
}: {
  title: string;
  description: string;
  label: string;
  options: Option[];
  initial: string[];
  submitLabel: string;
  save: (values: string[]) => Promise<WorkflowResult>;
  onDone: () => void;
  close: () => void;
  sheet?: boolean;
}) {
  const t = useTranslations("workflowRules");
  const tCat = useTranslations("workflow");
  const tActions = useTranslations("actions");
  const [selected, setSelected] = useState<Set<string>>(new Set(initial));
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();

  const toggle = (value: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(value)) next.add(value);
      return next;
    });

  const submit = () => {
    if (selected.size === 0 && initial.length === 0) {
      setError(t("pickOne"));
      return;
    }
    startTransition(async () => {
      try {
        const result = await save(
          options.map((o) => o.value).filter((v) => selected.has(v)),
        );
        if ("error" in result) {
          setError(tCat(`errors.${result.error}`));
          return;
        }
        onDone();
        close();
      } catch {
        setError(tCat("errors.failed"));
      }
    });
  };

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
        <div className={styles.config}>
          <p className={styles.configDesc}>{description}</p>
          <fieldset className={styles.configField}>
            <legend className={styles.configLabel}>{label}</legend>
            <div className={styles.targets}>
              {options.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className={styles.option}
                  aria-pressed={selected.has(option.value)}
                  onClick={() => toggle(option.value)}
                >
                  {selected.has(option.value) ? (
                    <Icon icon="lucide:check" width={13} />
                  ) : option.icon ? (
                    <Icon icon={option.icon} width={13} color={option.color} />
                  ) : null}
                  {option.label}
                </button>
              ))}
            </div>
          </fieldset>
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
        <Button variant="primary" disabled={isPending} onClick={submit}>
          {submitLabel}
        </Button>
      </ModalFooter>
    </Modal>
  );
}
