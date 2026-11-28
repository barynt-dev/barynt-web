"use client";

import type {
  EditorReferenceSelection,
  EditorReferenceSide,
  EditorReferences,
} from "@barynt/plugin-sdk";
import { parseEditorReferenceRange } from "@barynt/plugin-sdk";
import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { SelectMenu } from "@/components/ui/atoms/SelectMenu/SelectMenu";
import styles from "./linkForm.module.scss";

export function ReferencePicker({
  data,
  busy,
  failed,
  onPick,
  onMore,
  onClose,
}: {
  data: EditorReferences;
  busy: boolean;
  failed: boolean;
  onPick: (selection: EditorReferenceSelection) => void;
  onMore: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("editor");
  const [id, setId] = useState(data.selected ?? data.choices[0]?.id);
  const [side, setSide] = useState<EditorReferenceSide>(data.side ?? "new");
  const rangeInput = useRef<HTMLInputElement>(null);
  const [range, setRange] = useState(data.line ? String(data.line) : "");
  const selected = data.choices.find((choice) => choice.id === id);
  const version = selected?.sides.includes(side) ? side : selected?.sides[0];
  const lines = parseEditorReferenceRange(range);
  const submit = () => {
    if (!busy && selected && version && lines !== null)
      onPick({ id: selected.id, side: version, ...(lines && { lines }) });
  };

  return (
    <div
      className={`${styles.form} ${styles.referencePicker}`}
      role="dialog"
      aria-label={t("reference")}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
    >
      <SelectMenu
        items={data.choices.map(({ id, label }) => ({
          value: id,
          label,
          icon: <Icon icon="lucide:file" width={15} />,
        }))}
        value={id ?? null}
        searchable
        checkMark
        placeholder={t("referenceSearch")}
        onPick={(value) => {
          if (busy || typeof value !== "string") return;
          if (value !== id) {
            setId(value);
            setSide("new");
            setRange("");
          }
          rangeInput.current?.focus();
        }}
      />
      {data.more && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={onMore}
          disabled={busy}
        >
          {t("referenceMore")}
        </Button>
      )}
      <div className={`${styles.row} ${styles.referenceFields}`}>
        <Icon icon="lucide:link" width={15} className={styles.icon} />
        <select
          className={styles.referenceSide}
          value={version ?? ""}
          aria-label={t("referenceVersion")}
          disabled={busy || (selected?.sides.length ?? 0) < 2}
          onChange={(event) =>
            setSide(event.target.value === "old" ? "old" : "new")
          }
        >
          {selected?.sides.map((value) => (
            <option value={value} key={value}>
              {t(value === "old" ? "referenceBefore" : "referenceAfter")}
            </option>
          ))}
        </select>
        <input
          ref={rangeInput}
          className={styles.input}
          aria-label={t("referenceLines")}
          placeholder={t("referenceLines")}
          value={range}
          disabled={busy}
          aria-invalid={lines === null}
          onChange={(event) => setRange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            submit();
          }}
        />
        <button
          type="button"
          className={styles.action}
          aria-label={t("referenceApply")}
          title={t("referenceApply")}
          disabled={!selected || lines === null || busy}
          onClick={submit}
        >
          <Icon icon="lucide:check" width={15} />
        </button>
      </div>
      {failed && (
        <div role="alert" className={styles.referenceError}>
          {t("referenceFailed")}
        </div>
      )}
    </div>
  );
}
