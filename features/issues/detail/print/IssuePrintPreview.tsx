"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { Switch } from "@/components/ui/atoms/Switch/Switch";
import { ModalFooter } from "@/components/ui/layout/Modal/components/ModalFooter";
import { ModalHeader } from "@/components/ui/layout/Modal/components/ModalHeader";
import { Modal } from "@/components/ui/layout/Modal/Modal";
import type { IssueComposerData } from "@/features/issues/types";
import type { IssueDetail } from "@/types";
import { IssuePrintDocument } from "./IssuePrintDocument";
import styles from "./issuePrintPreview.module.scss";
import {
  loadPrintOptions,
  PRINT_SECTIONS,
  type PrintOptions,
  savePrintOptions,
} from "./print-options";

/**
 * "Print…": the issue as it goes on paper, next to what it takes along.
 * Every switch changes the sheet at once. Opens with the choice made last
 * time; printing keeps it for the next print and for ⌘P.
 */
export function IssuePrintPreview({
  issue,
  data,
  close,
  onPrint,
}: {
  issue: IssueDetail;
  data: IssueComposerData;
  close: () => void;
  onPrint: (options: PrintOptions) => void;
}) {
  const t = useTranslations("issuePrint");
  const [options, setOptions] = useState(loadPrintOptions);

  const print = () => {
    savePrintOptions(options);
    close();
    // After the window is gone, so it is not in the picture.
    requestAnimationFrame(() => onPrint(options));
  };

  return (
    <Modal width="min(76rem, calc(100vw - 2rem))" className={styles.modal}>
      <ModalHeader
        title={t("dialogTitle")}
        onClose={close}
        closeLabel={t("cancel")}
      />
      <div className={styles.layout}>
        <aside className={styles.options}>
          <fieldset className={styles.group}>
            <legend className={styles.title}>{t("contents")}</legend>
            {PRINT_SECTIONS.map((section) => (
              <Switch
                key={section}
                checked={options.sections[section]}
                label={t(`section_${section}`)}
                onChange={(on) =>
                  setOptions((current) => ({
                    ...current,
                    sections: { ...current.sections, [section]: on },
                  }))
                }
              />
            ))}
          </fieldset>
          <p className={styles.note}>{t("alwaysIncluded")}</p>
          <p className={styles.note}>{t("previewNote")}</p>
          <p className={styles.note}>{t("remembered")}</p>
        </aside>
        {/* Paper is light whatever the theme, as in the print. */}
        <div className={styles.stage} data-theme="light">
          <div className={styles.paper}>
            <IssuePrintDocument
              issue={issue}
              data={data}
              options={options}
              preview
            />
          </div>
        </div>
      </div>
      <ModalFooter>
        <Button type="button" variant="ghost" onClick={close}>
          {t("cancel")}
        </Button>
        <Button type="button" variant="primary" autoFocus onClick={print}>
          {t("confirm")}
        </Button>
      </ModalFooter>
    </Modal>
  );
}
