"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { Input } from "@/components/ui/atoms/Input/Input";
import { NativeSelect } from "@/components/ui/atoms/NativeSelect/NativeSelect";
import { SelectEmpty } from "@/components/ui/atoms/SelectMenu/atoms/SelectAction";
import { SelectMenu } from "@/components/ui/atoms/SelectMenu/SelectMenu";
import { Switch } from "@/components/ui/atoms/Switch/Switch";
import { ModalFooter } from "@/components/ui/layout/Modal/components/ModalFooter";
import { ModalHeader } from "@/components/ui/layout/Modal/components/ModalHeader";
import { Modal, ModalBody } from "@/components/ui/layout/Modal/Modal";
import type { CloneOptions } from "@/features/issues/data/actions";
import {
  deleteIssueLayoutTemplate,
  type IssueLayoutTemplate,
  listIssueLayoutTemplates,
} from "@/features/issues/widgets/issue-layout-actions";
import type { WorkflowValues } from "@/lib/workflow-values";
import type { Project } from "@/types";
import styles from "./issueMenuDialogs.module.scss";

/** "Clone…": the copy's title and what it takes along. */
export function CloneIssueDialog({
  title,
  hasDescription,
  hasAssignee,
  subIssues,
  relations,
  close,
  onClone,
}: {
  title: string;
  hasDescription: boolean;
  hasAssignee: boolean;
  subIssues: number;
  relations: number;
  close: () => void;
  onClone: (options: CloneOptions) => void;
}) {
  const t = useTranslations("issueMenu");
  const formId = useId();
  const [options, setOptions] = useState<CloneOptions>({
    title,
    description: true,
    assignee: true,
    subIssues: false,
    relations: false,
  });
  const set = (key: keyof CloneOptions) => (on: boolean) =>
    setOptions((current) => ({ ...current, [key]: on }));
  const rows: { key: keyof CloneOptions; label: string; shown: boolean }[] = [
    { key: "description", label: t("cloneDescription"), shown: hasDescription },
    { key: "assignee", label: t("cloneAssignee"), shown: hasAssignee },
    {
      key: "subIssues",
      label: t("cloneSubIssues", { count: subIssues }),
      shown: subIssues > 0,
    },
    {
      key: "relations",
      label: t("cloneRelations", { count: relations }),
      shown: relations > 0,
    },
  ];

  return (
    <Modal width={460}>
      <ModalHeader
        title={t("cloneTitle")}
        onClose={close}
        closeLabel={t("cancel")}
      />
      <ModalBody>
        <form
          id={formId}
          className={styles.body}
          onSubmit={(event) => {
            event.preventDefault();
            close();
            onClone(options);
          }}
        >
          <Input
            label={t("cloneName")}
            value={options.title}
            maxLength={500}
            autoFocus
            onChange={(event) =>
              setOptions((current) => ({
                ...current,
                title: event.target.value,
              }))
            }
          />
          <div className={styles.options}>
            <span className={styles.optionsTitle}>{t("cloneTakes")}</span>
            <p className={styles.note}>{t("cloneAlways")}</p>
            {rows
              .filter((row) => row.shown)
              .map((row) => (
                <Switch
                  key={row.key}
                  checked={!!options[row.key]}
                  label={row.label}
                  onChange={set(row.key)}
                />
              ))}
            <p className={styles.note}>{t("cloneNever")}</p>
          </div>
        </form>
      </ModalBody>
      <ModalFooter>
        <Button type="button" variant="ghost" onClick={close}>
          {t("cancel")}
        </Button>
        <Button type="submit" form={formId} variant="primary">
          {t("cloneConfirm")}
        </Button>
      </ModalFooter>
    </Modal>
  );
}

/** One value the target project doesn't offer, with what it can become. */
export interface MoveMapping {
  field: keyof WorkflowValues;
  /** The field's name ("Status"). */
  label: string;
  /** The value's name in the old project. */
  from: string;
  options: { value: string; label: string }[];
  /** The suggestion (`moveFallbacks`). */
  value: string;
}

/**
 * "Move to another project…" when the target project doesn't offer the
 * issue's status, type or priority (BARY-283): one choice per value, each
 * set to a suggestion. Without such a value the plain confirm is enough.
 */
export function MoveIssueDialog({
  title,
  text,
  mappings,
  close,
  onMove,
}: {
  title: string;
  text: string;
  mappings: MoveMapping[];
  close: () => void;
  onMove: (values: Partial<WorkflowValues>) => void;
}) {
  const t = useTranslations("issueMenu");
  const formId = useId();
  const [chosen, setChosen] = useState<Record<string, string>>(() =>
    Object.fromEntries(mappings.map((m) => [m.field, m.value])),
  );

  return (
    <Modal width={460}>
      <ModalHeader title={title} onClose={close} closeLabel={t("cancel")} />
      <ModalBody>
        <form
          id={formId}
          className={styles.body}
          onSubmit={(event) => {
            event.preventDefault();
            close();
            onMove({
              ...(chosen.status !== undefined && { status: chosen.status }),
              ...(chosen.type !== undefined && { type: chosen.type }),
              ...(chosen.priority !== undefined && {
                priority: Number(chosen.priority),
              }),
            });
          }}
        >
          <p className={styles.note}>{text}</p>
          <div className={styles.options}>
            <span className={styles.optionsTitle}>{t("moveMapTitle")}</span>
            <p className={styles.note}>{t("moveMapText")}</p>
            {mappings.map((m) => (
              <div key={m.field} className={styles.mapRow}>
                <span className={styles.mapFrom}>
                  <span className={styles.mapField}>{m.label}</span>
                  {m.from}
                </span>
                <Icon icon="lucide:arrow-right" width={14} aria-hidden="true" />
                <NativeSelect
                  label={t("moveMapTo", { field: m.label, value: m.from })}
                  items={m.options}
                  value={chosen[m.field]}
                  onChange={(value) =>
                    setChosen((current) => ({ ...current, [m.field]: value }))
                  }
                />
              </div>
            ))}
          </div>
        </form>
      </ModalBody>
      <ModalFooter>
        <Button type="button" variant="ghost" onClick={close}>
          {t("cancel")}
        </Button>
        <Button type="submit" form={formId} variant="primary">
          {t("moveConfirm")}
        </Button>
      </ModalFooter>
    </Modal>
  );
}

/** "Save layout as template…": a name; the workspace's templates below,
 *  each to delete. One with the same name is replaced. */
export function SaveLayoutTemplateDialog({
  projectId,
  close,
  onSave,
}: {
  projectId: string;
  close: () => void;
  onSave: (name: string) => void;
}) {
  const t = useTranslations("issueMenu");
  const formId = useId();
  const [name, setName] = useState("");
  const [templates, setTemplates] = useState<IssueLayoutTemplate[]>([]);

  useEffect(() => {
    let current = true;
    listIssueLayoutTemplates(projectId).then((result) => {
      if (current && result) setTemplates(result.templates);
    });
    return () => {
      current = false;
    };
  }, [projectId]);

  const replaces = templates.some(
    (each) => each.name.toLocaleLowerCase() === name.trim().toLocaleLowerCase(),
  );

  return (
    <Modal width={460}>
      <ModalHeader
        title={t("saveTemplateTitle")}
        onClose={close}
        closeLabel={t("cancel")}
      />
      <ModalBody>
        <form
          id={formId}
          className={styles.body}
          onSubmit={(event) => {
            event.preventDefault();
            if (!name.trim()) return;
            close();
            onSave(name.trim());
          }}
        >
          <p className={styles.note}>{t("saveTemplateText")}</p>
          <Input
            label={t("templateName")}
            value={name}
            maxLength={60}
            autoFocus
            hint={replaces ? t("templateReplaces") : undefined}
            onChange={(event) => setName(event.target.value)}
          />
          {templates.length > 0 && (
            <div className={styles.options}>
              <span className={styles.optionsTitle}>{t("templates")}</span>
              <ul className={styles.templates}>
                {templates.map((template) => (
                  <li key={template.id}>
                    <Icon icon="lucide:layout-template" width={15} />
                    <span>{template.name}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      icon={<Icon icon="lucide:trash-2" width={14} />}
                      aria-label={t("deleteTemplate", { name: template.name })}
                      title={t("deleteTemplate", { name: template.name })}
                      onClick={async () => {
                        if (
                          await deleteIssueLayoutTemplate(
                            projectId,
                            template.id,
                          )
                        )
                          setTemplates((all) =>
                            all.filter((each) => each.id !== template.id),
                          );
                      }}
                    />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </form>
      </ModalBody>
      <ModalFooter>
        <Button type="button" variant="ghost" onClick={close}>
          {t("cancel")}
        </Button>
        <Button
          type="submit"
          form={formId}
          variant="primary"
          disabled={!name.trim()}
        >
          {t("saveTemplate")}
        </Button>
      </ModalFooter>
    </Modal>
  );
}

/** "Apply layout…": the workspace's templates, then the other projects. */
export function ApplyLayoutMenu({
  projectId,
  projects,
  onPick,
  done,
}: {
  projectId: string;
  projects: Project[];
  onPick: (source: { template: string } | { project: string }) => void;
  done: () => void;
}) {
  const t = useTranslations("issueMenu");
  const [templates, setTemplates] = useState<IssueLayoutTemplate[]>();

  useEffect(() => {
    let current = true;
    listIssueLayoutTemplates(projectId).then((result) => {
      if (current) setTemplates(result?.templates ?? []);
    });
    return () => {
      current = false;
    };
  }, [projectId]);

  const others = projects.filter((p) => p.id !== projectId);
  return (
    <SelectMenu
      searchable={(templates?.length ?? 0) + others.length > 8}
      placeholder={t("searchLayout")}
      value={null}
      items={[
        ...(templates ?? []).map((template) => ({
          value: `template:${template.id}`,
          label: template.name,
          hint: t("template"),
          icon: <Icon icon="lucide:layout-template" width={15} />,
        })),
        ...others.map((p) => ({
          value: `project:${p.id}`,
          label: p.name,
          hint: t("projectLayout"),
          icon: <Icon icon="lucide:folder" width={15} color={p.color} />,
        })),
      ]}
      onPick={(value) => {
        done();
        const text = String(value);
        const at = text.indexOf(":");
        const kind = text.slice(0, at);
        const id = text.slice(at + 1);
        if (kind === "template") onPick({ template: id });
        else if (kind === "project") onPick({ project: id });
      }}
      onClose={done}
      emptyState={() => (
        <SelectEmpty>{templates ? t("noLayouts") : t("loading")}</SelectEmpty>
      )}
    />
  );
}
