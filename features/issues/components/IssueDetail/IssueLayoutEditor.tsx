"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { ModalFooter } from "@/components/ui/layout/Modal/components/ModalFooter";
import { ModalHeader } from "@/components/ui/layout/Modal/components/ModalHeader";
import { Modal, ModalBody } from "@/components/ui/layout/Modal/Modal";
import {
  DEFAULT_ISSUE_DETAIL_ARRANGEMENT,
  type IssueDetailArrangement,
} from "@/features/issues/detail-layout";
import {
  loadIssueDetailArrangement,
  saveIssueDetailArrangement,
} from "@/features/issues/detail-layout-actions";
import type { DetailFieldKey } from "@/features/projects/detail-fields";
import { useModal } from "@/lib/context";
import styles from "./issueDetail.module.scss";

export function useIssueArrangement(projectId: string) {
  const [loaded, setLoaded] = useState<{
    projectId: string;
    arrangement: IssueDetailArrangement | null;
  }>();

  useEffect(() => {
    let current = true;
    loadIssueDetailArrangement(projectId)
      .then((result) => {
        if (current && result) setLoaded({ projectId, ...result });
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [projectId]);

  const ready = loaded?.projectId === projectId;
  return {
    ready,
    arrangement: ready ? loaded.arrangement : null,
    async save(arrangement: IssueDetailArrangement | null) {
      if (!(await saveIssueDetailArrangement(projectId, arrangement)))
        return false;
      setLoaded((value) =>
        value?.projectId === projectId ? { projectId, arrangement } : value,
      );
      return true;
    },
  };
}

export function IssueLayoutButton({
  layout,
  visibleFields,
}: {
  layout: ReturnType<typeof useIssueArrangement>;
  visibleFields: Set<DetailFieldKey>;
}) {
  const t = useTranslations("issueLayout");
  const { openModal } = useModal();
  if (!layout.ready) return null;
  return (
    <Button
      variant="ghost"
      size="sm"
      icon={<Icon icon="lucide:layout-template" width={15} />}
      aria-label={t("edit")}
      title={t("edit")}
      onClick={() =>
        openModal(({ close }) => (
          <IssueLayoutEditor
            initial={layout.arrangement}
            visibleFields={visibleFields}
            save={layout.save}
            close={close}
          />
        ))
      }
    />
  );
}

function IssueLayoutEditor({
  initial,
  visibleFields,
  save,
  close,
}: {
  initial: IssueDetailArrangement | null;
  visibleFields: Set<DetailFieldKey>;
  save: (layout: IssueDetailArrangement | null) => Promise<boolean>;
  close: () => void;
}) {
  const t = useTranslations();
  const [draft, setDraft] = useState(
    initial ?? DEFAULT_ISSUE_DETAIL_ARRANGEMENT,
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const areas = [
    { id: "main", title: t("issueLayout.main") },
    { id: "sidebar", title: t("issueLayout.sidebar") },
    ...draft.tabs,
  ];

  function moveField(key: DetailFieldKey, area: string) {
    setDraft(({ fields, tabs }) => ({
      fields: [...fields.filter((field) => field.key !== key), { key, area }],
      tabs,
    }));
  }

  function reorderField(key: DetailFieldKey, adjacentKey: DetailFieldKey) {
    setDraft(({ fields, tabs }) => {
      const next = [...fields];
      const from = next.findIndex((field) => field.key === key);
      const to = next.findIndex((field) => field.key === adjacentKey);
      [next[from], next[to]] = [next[to], next[from]];
      return { fields: next, tabs };
    });
  }

  async function submit(layout: IssueDetailArrangement | null) {
    setPending(true);
    setError(false);
    try {
      if (await save(layout)) {
        close();
        return;
      }
    } catch {
      // Keep the draft open so the user can retry.
    }
    setError(true);
    setPending(false);
  }

  return (
    <Modal>
      <ModalHeader
        title={t("issueLayout.edit")}
        onClose={close}
        closeLabel={t("actions.close")}
      />
      <ModalBody>
        <p>{t("issueLayout.scope")}</p>
        <fieldset className={styles.layoutEditor} disabled={pending}>
          {areas.map((area, areaIndex) => {
            const fields = draft.fields.filter(
              (field) => field.area === area.id && visibleFields.has(field.key),
            );
            return (
              <section className={styles.layoutArea} key={area.id}>
                <header className={styles.layoutRow}>
                  {areaIndex < 2 ? (
                    <strong>{area.title}</strong>
                  ) : (
                    <>
                      <input
                        aria-label={t("issueLayout.tabName")}
                        value={area.title}
                        maxLength={40}
                        onChange={(event) =>
                          setDraft(({ fields, tabs }) => ({
                            fields,
                            tabs: tabs.map((tab) =>
                              tab.id === area.id
                                ? { ...tab, title: event.target.value }
                                : tab,
                            ),
                          }))
                        }
                      />
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setDraft(({ fields, tabs }) => ({
                            fields: fields.map((field) =>
                              field.area === area.id
                                ? { ...field, area: "main" }
                                : field,
                            ),
                            tabs: tabs.filter((tab) => tab.id !== area.id),
                          }))
                        }
                      >
                        {t("issueLayout.removeTab")}
                      </Button>
                    </>
                  )}
                </header>
                {fields.map(({ key }, index) => {
                  const label =
                    key === "attachments" || key === "relations"
                      ? t(`${key}.title`)
                      : t(`fields.${key}`);
                  return (
                    <div className={styles.layoutRow} key={key}>
                      <span>{label}</span>
                      <select
                        aria-label={t("issueLayout.moveField", {
                          field: label,
                        })}
                        value={area.id}
                        onChange={(event) => moveField(key, event.target.value)}
                      >
                        {areas.map((destination) => (
                          <option key={destination.id} value={destination.id}>
                            {destination.title}
                          </option>
                        ))}
                      </select>
                      {([-1, 1] as const).map((direction) => {
                        const adjacent = fields[index + direction];
                        const action = t(
                          direction === -1
                            ? "issueLayout.moveUp"
                            : "issueLayout.moveDown",
                          { field: label },
                        );
                        return (
                          <Button
                            key={direction}
                            size="sm"
                            variant="ghost"
                            icon={
                              <Icon
                                icon={
                                  direction === -1
                                    ? "lucide:arrow-up"
                                    : "lucide:arrow-down"
                                }
                                width={15}
                              />
                            }
                            title={action}
                            aria-label={action}
                            disabled={!adjacent}
                            onClick={() =>
                              adjacent && reorderField(key, adjacent.key)
                            }
                          />
                        );
                      })}
                    </div>
                  );
                })}
              </section>
            );
          })}
          <Button
            variant="outline"
            size="sm"
            disabled={draft.tabs.length >= 8}
            onClick={() =>
              setDraft(({ fields, tabs }) => ({
                fields,
                tabs: [
                  ...tabs,
                  {
                    id: `tab-${crypto.randomUUID()}`,
                    title: t("issueLayout.newTab"),
                  },
                ],
              }))
            }
          >
            {t("issueLayout.addTab")}
          </Button>
        </fieldset>
        {error && <p role="alert">{t("issueLayout.saveError")}</p>}
      </ModalBody>
      <ModalFooter>
        <Button
          variant="ghost"
          size="sm"
          disabled={pending || !initial}
          onClick={() => void submit(null)}
        >
          {t("issueLayout.reset")}
        </Button>
        <Button
          variant="primary"
          size="sm"
          disabled={pending || draft.tabs.some((tab) => !tab.title.trim())}
          onClick={() => void submit(draft)}
        >
          {t("issueLayout.save")}
        </Button>
      </ModalFooter>
    </Modal>
  );
}
