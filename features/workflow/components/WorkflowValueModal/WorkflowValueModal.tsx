"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { ColorPicker } from "@/components/ui/atoms/ColorPicker/ColorPicker";
import { Input } from "@/components/ui/atoms/Input/Input";
import { NativeSelect } from "@/components/ui/atoms/NativeSelect/NativeSelect";
import { Switch } from "@/components/ui/atoms/Switch/Switch";
import {
  ModalFooter,
  ModalShortcut,
} from "@/components/ui/layout/Modal/components/ModalFooter";
import { ModalHeader } from "@/components/ui/layout/Modal/components/ModalHeader";
import { SheetHeader } from "@/components/ui/layout/Modal/components/SheetHeader";
import { Modal, ModalBody } from "@/components/ui/layout/Modal/Modal";
import {
  createIssueType,
  createPriority,
  createStatus,
  updateIssueType,
  updatePriority,
  updateStatus,
} from "@/features/workflow/actions";
import type {
  WorkflowPriorityRow,
  WorkflowResult,
  WorkflowStatusRow,
  WorkflowTypeRow,
} from "@/features/workflow/types";
import { STATUS_CATEGORIES, type StatusCategory } from "@/lib/status-category";
import { PALETTE } from "@/lib/utils";
import { useSwipeToClose } from "@/lib/utils/useSwipeToClose";
import { WORKFLOW_ICONS } from "@/lib/workflow-icons";
import {
  FALLBACK_TYPE_ICON,
  priorityIcon,
  STATUS_CATEGORY_ICONS,
} from "@/lib/workflow-values";
import { useWorkflowValues } from "@/lib/workflow-values-context";
import styles from "./workflowValueModal.module.scss";

/** What is being edited: a kind, and the row unless it's a new one. */
export type WorkflowValueTarget =
  | { kind: "status"; row?: WorkflowStatusRow; category?: StatusCategory }
  | { kind: "priority"; row?: WorkflowPriorityRow }
  | { kind: "type"; row?: WorkflowTypeRow };

export type WorkflowValueModalProps = WorkflowValueTarget & {
  workspaceId: string;
  onDone: () => void;
  close: () => void;
  /** A bottom sheet (phone) instead of a dialog. */
  sheet?: boolean;
};

/**
 * Create or edit a status, priority or issue type (BARY-282). The common
 * fields are name, colour and icon; a status adds its short name, category,
 * board column and default flag, a priority its urgent flag. The key is
 * fixed once the value exists, so it's only shown.
 */
export function WorkflowValueModal(props: WorkflowValueModalProps) {
  const { kind, workspaceId, onDone, close, sheet } = props;
  const t = useTranslations("workflow");
  const tActions = useTranslations("actions");
  const [isPending, startTransition] = useTransition();
  const bodyRef = useRef<HTMLDivElement>(null);
  const swipe = useSwipeToClose(close, bodyRef);

  const status = props.kind === "status" ? props.row : undefined;
  const priority = props.kind === "priority" ? props.row : undefined;
  const row = props.row;

  const [name, setName] = useState(row?.name ?? "");
  const [short, setShort] = useState(status?.short ?? "");
  const [color, setColor] = useState(row?.color ?? PALETTE[0]);
  const [icon, setIcon] = useState<string | null>(row?.icon ?? null);
  const [category, setCategory] = useState<StatusCategory>(
    status?.category ??
      (props.kind === "status" ? props.category : undefined) ??
      "unstarted",
  );
  const [isColumn, setIsColumn] = useState(status?.isColumn ?? true);
  const [isDefault, setIsDefault] = useState(status?.isDefault ?? false);
  const [urgent, setUrgent] = useState(priority?.urgent ?? false);
  const [error, setError] = useState("");

  const trimmed = name.trim();
  // "No priority" stays what it is: never urgent.
  const isNone = kind === "priority" && priority?.level === 0;
  // Without its own icon a status shows its category's (BARY-281), a
  // priority the one of its rank (a new one goes on top), a type the square.
  const { priorities } = useWorkflowValues();
  const automaticIcon = () => {
    if (kind === "status") return STATUS_CATEGORY_ICONS[category];
    if (kind !== "priority") return FALLBACK_TYPE_ICON;
    const level =
      priority?.level ?? Math.max(0, ...priorities.map((p) => p.id)) + 1;
    return priorityIcon(level, [
      ...priorities.filter((p) => p.id !== level),
      { id: level, urgent: urgent && !isNone, projectId: null },
    ]);
  };
  const shownIcon = icon ?? automaticIcon();

  const save = (): Promise<WorkflowResult> => {
    const common = { name: trimmed, color, icon };
    if (kind === "status") {
      const input = { ...common, short, category, isColumn, isDefault };
      return row
        ? updateStatus(row.id, input)
        : createStatus(workspaceId, input);
    }
    if (kind === "priority") {
      const input = { ...common, urgent };
      return row
        ? updatePriority(row.id, input)
        : createPriority(workspaceId, input);
    }
    return row
      ? updateIssueType(row.id, common)
      : createIssueType(workspaceId, common);
  };

  const submit = () => {
    if (!trimmed || isPending) return;
    startTransition(async () => {
      try {
        const result = await save();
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
  };

  const title = t(row ? `editTitle.${kind}` : `newTitle.${kind}`);

  return (
    <Modal
      width={520}
      variant={sheet ? "sheet" : "dialog"}
      style={sheet ? swipe.style : undefined}
      {...(sheet ? swipe.handlers : {})}
    >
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

      <ModalBody ref={bodyRef}>
        <form
          className={styles.form}
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <div className={styles.row}>
            <Input
              label={t("name")}
              value={name}
              autoFocus={!sheet}
              maxLength={40}
              placeholder={t(`namePlaceholder.${kind}`)}
              onChange={(e) => {
                setName(e.target.value);
                setError("");
              }}
            />
            {kind === "status" && (
              <Input
                label={t("short")}
                value={short}
                maxLength={12}
                placeholder={trimmed.slice(0, 12) || t("shortPlaceholder")}
                onChange={(e) => setShort(e.target.value)}
              />
            )}
          </div>

          {row && (
            <p className={styles.key}>
              {t("key")} <code>{row.key}</code>
              {"level" in row && (
                <>
                  {" · "}
                  {t("level")} <code>{row.level}</code>
                </>
              )}
            </p>
          )}

          {kind === "status" && (
            <div className={styles.field}>
              <span className={styles.fieldLabel}>{t("category")}</span>
              <NativeSelect
                label={t("category")}
                value={category}
                onChange={(v) => setCategory(v as StatusCategory)}
                items={STATUS_CATEGORIES.map((c) => ({
                  value: c,
                  label: t(`categories.${c}`),
                }))}
              />
              <p className={styles.hint}>{t(`categoryHints.${category}`)}</p>
            </div>
          )}

          <div className={styles.field}>
            <span className={styles.fieldLabel}>{t("color")}</span>
            <ColorPicker
              value={color}
              onChange={setColor}
              swatchLabel={(c) => t("pickColor", { color: c })}
            />
          </div>

          <div className={styles.field}>
            <span className={styles.fieldLabel}>{t("icon")}</span>
            <div className={styles.icons}>
              <button
                type="button"
                className={styles.iconBtn}
                aria-pressed={icon === null}
                title={t("iconAuto")}
                aria-label={t("iconAuto")}
                onClick={() => setIcon(null)}
              >
                <Icon icon="lucide:wand-sparkles" width={16} />
              </button>
              {WORKFLOW_ICONS.map((name) => (
                <button
                  key={name}
                  type="button"
                  className={styles.iconBtn}
                  aria-pressed={icon === name}
                  title={name.replace("lucide:", "")}
                  aria-label={name.replace("lucide:", "")}
                  onClick={() => setIcon(name)}
                >
                  <Icon icon={name} width={16} />
                </button>
              ))}
            </div>
            <p className={styles.hint}>{t(`iconHint.${kind}`)}</p>
          </div>

          {kind === "status" && (
            <div className={styles.switches}>
              <Switch
                checked={isColumn}
                onChange={setIsColumn}
                label={t("isColumn")}
              />
              <Switch
                checked={isDefault}
                onChange={setIsDefault}
                label={t("isDefault")}
              />
            </div>
          )}
          {kind === "priority" && !isNone && (
            <div className={styles.switches}>
              <Switch
                checked={urgent}
                onChange={setUrgent}
                label={t("urgent")}
                color="danger"
              />
              <p className={styles.hint}>{t("urgentHint")}</p>
            </div>
          )}

          <div className={styles.preview}>
            <span className={styles.previewLabel}>{t("preview")}</span>
            <span className={styles.previewValue}>
              <Icon icon={shownIcon} width={16} color={color} />
              {trimmed || t(`namePlaceholder.${kind}`)}
            </span>
          </div>

          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}

          {/* Submit via Enter — the button below sits outside the form. */}
          <button type="submit" hidden />
        </form>
      </ModalBody>

      <ModalFooter hint={<ModalShortcut keys="enter" />}>
        {!sheet && (
          <Button variant="ghost" disabled={isPending} onClick={close}>
            {tActions("cancel")}
          </Button>
        )}
        <Button
          variant="primary"
          disabled={!trimmed || isPending}
          onClick={submit}
        >
          {row ? tActions("save") : tActions("create")}
        </Button>
      </ModalFooter>
    </Modal>
  );
}
