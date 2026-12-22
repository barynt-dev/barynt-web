"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { Input } from "@/components/ui/atoms/Input/Input";
import { NativeSelect } from "@/components/ui/atoms/NativeSelect/NativeSelect";
import { ModalFooter } from "@/components/ui/layout/Modal/components/ModalFooter";
import { ModalHeader } from "@/components/ui/layout/Modal/components/ModalHeader";
import { SheetHeader } from "@/components/ui/layout/Modal/components/SheetHeader";
import { Modal, ModalBody } from "@/components/ui/layout/Modal/Modal";
import type { FieldsPatch } from "@/features/workflow/useMoveGuard";
import type { RequiredField } from "@/lib/workflow-rules";
import type { Label, User } from "@/types";
import styles from "./requiredFieldsModal.module.scss";

/**
 * A status asks for fields the issue doesn't have yet (BARY-285): instead of
 * an error, this window asks for them on the way. The move goes ahead with
 * them, in one change.
 */
export function RequiredFieldsModal({
  to,
  missing,
  members,
  labels,
  sheet,
  onSubmit,
  onCancel,
}: {
  to: string;
  missing: RequiredField[];
  members: User[];
  labels: Label[];
  sheet?: boolean;
  onSubmit: (patch: FieldsPatch) => void;
  onCancel: () => void;
}) {
  const t = useTranslations("workflowRules");
  const tActions = useTranslations("actions");
  const [assignee, setAssignee] = useState("");
  const [storyPoints, setStoryPoints] = useState("");
  const [estimate, setEstimate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [label, setLabel] = useState("");

  const values: Record<RequiredField, string> = {
    assignee,
    storyPoints,
    estimate,
    dueDate,
    labels: label,
  };
  const complete = missing.every((field) => values[field].trim() !== "");

  const submit = () => {
    if (!complete) return;
    const patch: FieldsPatch = {};
    if (missing.includes("assignee")) patch.assignee = assignee;
    if (missing.includes("storyPoints"))
      patch.storyPoints = Number(storyPoints);
    if (missing.includes("estimate")) patch.estimateHours = Number(estimate);
    if (missing.includes("dueDate"))
      patch.dueDate = new Date(`${dueDate}T00:00:00`).getTime();
    if (missing.includes("labels")) patch.labels = [label];
    onSubmit(patch);
  };

  const field = (name: RequiredField) => {
    const text = t(`fields.${name}`);
    switch (name) {
      case "assignee":
        return (
          <NativeSelect
            label={text}
            value={assignee}
            onChange={setAssignee}
            items={[
              { value: "", label: "—" },
              ...members.map((m) => ({
                value: m.id,
                label: `${m.firstName} ${m.lastName}`.trim(),
              })),
            ]}
          />
        );
      case "labels":
        return (
          <NativeSelect
            label={text}
            value={label}
            onChange={setLabel}
            items={[
              { value: "", label: t("pickLabel") },
              ...labels.map((l) => ({ value: l.id, label: l.name })),
            ]}
          />
        );
      case "dueDate":
        return (
          <Input
            variant="date"
            aria-label={text}
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
          />
        );
      default:
        return (
          <Input
            variant="number"
            aria-label={text}
            min={0}
            step={name === "estimate" ? 0.5 : 1}
            value={name === "estimate" ? estimate : storyPoints}
            onChange={(e) =>
              (name === "estimate" ? setEstimate : setStoryPoints)(
                e.target.value,
              )
            }
          />
        );
    }
  };

  const title = t("fieldsTitle", { to });
  return (
    <Modal width={420} variant={sheet ? "sheet" : "dialog"}>
      {sheet ? (
        <SheetHeader
          title={title}
          onClose={onCancel}
          closeLabel={tActions("cancel")}
        />
      ) : (
        <ModalHeader
          title={title}
          onClose={onCancel}
          closeLabel={tActions("cancel")}
        />
      )}
      <ModalBody>
        <form
          className={styles.body}
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <p className={styles.desc}>{t("fieldsDesc")}</p>
          {missing.map((name) => (
            <div key={name} className={styles.row}>
              <span className={styles.label}>{t(`fields.${name}`)}</span>
              {field(name)}
            </div>
          ))}
        </form>
      </ModalBody>
      <ModalFooter>
        {!sheet && (
          <Button variant="ghost" onClick={onCancel}>
            {tActions("cancel")}
          </Button>
        )}
        <Button variant="primary" disabled={!complete} onClick={submit}>
          {t("fieldsMove")}
        </Button>
      </ModalFooter>
    </Modal>
  );
}
