"use client";

import { useTranslations } from "next-intl";
import { useId } from "react";
import { SegmentContent } from "@/components/ui/atoms/SegmentedControl/SegmentContent";
import { SegmentedControl } from "@/components/ui/atoms/SegmentedControl/SegmentedControl";
import styles from "./projectPicker.module.scss";

/**
 * What a personal webhook hears about (BARY-266): everything its owner can
 * see, or only the issues that concern them — assigned, created, watched or
 * mentioned in.
 */
export function FilterPicker({
  onlyMine,
  onChange,
  disabled,
}: {
  onlyMine: boolean;
  onChange: (onlyMine: boolean) => void;
  disabled?: boolean;
}) {
  const t = useTranslations("webhooks");
  const id = useId();
  return (
    <fieldset className={styles.section} aria-describedby={`${id}-desc`}>
      <legend className={styles.label}>{t("filterLabel")}</legend>
      <SegmentedControl
        fill
        value={onlyMine ? "mine" : "all"}
        onChange={(mode) => onChange(mode === "mine")}
        items={[
          {
            value: "all",
            label: t("filterAll"),
            buttonProps: { disabled },
          },
          {
            value: "mine",
            label: t("filterMine"),
            buttonProps: { disabled },
          },
        ]}
      />
      <SegmentContent>
        <span id={`${id}-desc`} className={styles.hint} aria-live="polite">
          {onlyMine ? t("filterMineDesc") : t("filterAllDesc")}
        </span>
      </SegmentContent>
    </fieldset>
  );
}
