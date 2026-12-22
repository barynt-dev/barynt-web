"use client";

import { Icon } from "@iconify/react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { NativeSelect } from "@/components/ui/atoms/NativeSelect/NativeSelect";
import { useConfirm } from "@/components/ui/layout/ConfirmDialog/ConfirmDialog";
import { PageHeader } from "@/components/ui/layout/PageHeader/PageHeader";
import {
  addWorkflowRule,
  applyWorkflowTemplate,
  deleteWorkflowRule,
  setTransitionLocked,
  updateWorkflowRule,
} from "@/features/workflow/rule-actions";
import type {
  WorkflowResult,
  WorkflowRuleStatus,
  WorkflowRulesView,
} from "@/features/workflow/types";
import { useModal } from "@/lib/context";
import { markLocalMutation } from "@/lib/realtime/localMutation";
import { STATUS_CATEGORIES } from "@/lib/status-category";
import { PHONE_QUERY, useMediaQuery } from "@/lib/utils/useMediaQuery";
import {
  needsConfig,
  pathAllowed,
  REQUIRED_FIELDS,
  RULE_KINDS,
  type RuleConfig,
  type RuleGroup,
  type RuleKind,
  TEMPLATE_KEYS,
  type TemplateKey,
  type WorkflowRuleLite,
} from "@/lib/workflow-rules";
import { statusIcon } from "@/lib/workflow-values";
import { RuleConfigModal } from "./RuleConfigModal";
import styles from "./workflowRules.module.scss";

/** The blocks in the palette; `block` is set through the "Moves on to" chips. */
const PALETTE: Record<RuleGroup, RuleKind[]> = {
  transition: ["forwardOnly", "noBack", "onlyFrom", "anywhere"],
  condition: ["roles", "fields", "subIssuesDone"],
  automation: ["assignMover", "parentFollows"],
};

const GROUP_ICON: Record<RuleGroup, string> = {
  transition: "lucide:arrow-right-left",
  condition: "lucide:shield-check",
  automation: "lucide:zap",
};

const DRAG_TYPE = "application/x-barynt-rule";

/**
 * The workflow page (BARY-285): blocks on top, one card per status below.
 * A block is dragged onto a status (or tapped, then the status — the way on
 * a phone); one that needs a choice asks for it first. A card lists its
 * blocks and opens to "Moves on to", where each target is locked or allowed
 * with a tap. Templates replace the page's rules with a ready set.
 *
 * In a project the workspace's rules show too, marked and read-only: they
 * apply there as well, and the project only adds its own.
 */
export function WorkflowRules({
  workspaceId,
  projectId,
  statuses,
  rules,
  roles,
}: WorkflowRulesView) {
  const t = useTranslations("workflowRules");
  const tCat = useTranslations("workflow");
  const tActions = useTranslations("actions");
  const router = useRouter();
  const confirm = useConfirm();
  const { openModal } = useModal();
  const isPhone = useMediaQuery(PHONE_QUERY);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [armed, setArmed] = useState<RuleKind | null>(null);
  const [dragKind, setDragKind] = useState<RuleKind | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());

  const nameOf = (key: string) =>
    statuses.find((s) => s.id === key)?.name ?? key;
  const roleName = (key: string) =>
    roles.find((r) => r.key === key)?.name ?? key;
  const isOwn = (rule: WorkflowRuleLite) => rule.projectId === projectId;

  const run = (action: () => Promise<WorkflowResult>) =>
    startTransition(async () => {
      setError("");
      try {
        const result = await action();
        if ("error" in result) setError(tCat(`errors.${result.error}`));
        else {
          // Our own change: no "there are changes" banner for it.
          markLocalMutation();
          router.refresh();
        }
      } catch {
        setError(tCat("errors.failed"));
      }
    });

  // ── Choices a block asks for ───────────────────────────────────────────────

  const optionsFor = (kind: RuleKind, status: string) => {
    if (kind === "roles")
      return {
        label: t("configRoles"),
        options: roles.map((r) => ({ value: r.key, label: r.name })),
      };
    if (kind === "fields")
      return {
        label: t("configFields"),
        options: REQUIRED_FIELDS.map((f) => ({
          value: f,
          label: t(`fields.${f}`),
        })),
      };
    return {
      label: t("configStatuses"),
      options: statuses
        .filter((s) => s.id !== status)
        .map((s) => ({
          value: s.id,
          label: s.name,
          icon: statusIcon(s),
          color: s.color,
        })),
    };
  };

  const configKey = (kind: RuleKind): keyof RuleConfig =>
    kind === "roles"
      ? "roles"
      : kind === "fields"
        ? "fields"
        : kind === "onlyFrom"
          ? "from"
          : "targets";

  const openConfig = (
    kind: RuleKind,
    status: string,
    selected: string[],
    save: (values: string[]) => Promise<WorkflowResult>,
  ) => {
    const { label, options } = optionsFor(kind, status);
    openModal(
      ({ close }) => (
        <RuleConfigModal
          title={t("configTitle", {
            name: t(`kinds.${kind}`).replace(/\s*…$/, ""),
            status: nameOf(status),
          })}
          description={t(`kinds.${kind}_desc`)}
          label={label}
          options={options}
          initial={selected}
          submitLabel={selected.length ? t("save") : t("add")}
          save={save}
          onDone={() => {
            markLocalMutation();
            router.refresh();
          }}
          close={close}
          sheet={isPhone}
        />
      ),
      isPhone ? { placement: "bottom" } : undefined,
    );
  };

  /** Puts `kind` on `status`, asking for its choice first when it has one. */
  const add = (kind: RuleKind, status: string) => {
    setArmed(null);
    setDragKind(null);
    setOver(null);
    if (!needsConfig(kind)) {
      run(() => addWorkflowRule(workspaceId, projectId, status, kind));
      return;
    }
    const existing = rules.find(
      (r) => isOwn(r) && r.status === status && r.kind === kind,
    );
    const key = configKey(kind);
    const current = (existing?.config[key] as string[] | undefined) ?? [];
    openConfig(kind, status, current, (values) =>
      existing
        ? updateWorkflowRule(existing.id, { [key]: values })
        : addWorkflowRule(workspaceId, projectId, status, kind, {
            [key]: values,
          }),
    );
  };

  const editRule = (rule: WorkflowRuleLite) => {
    const key = configKey(rule.kind);
    openConfig(
      rule.kind,
      rule.status,
      (rule.config[key] as string[] | undefined) ?? [],
      (values) => updateWorkflowRule(rule.id, { [key]: values }),
    );
  };

  const applyTemplate = async (template: TemplateKey) => {
    const name = t(`templates.${template}`);
    const yes = await confirm({
      title: t("templateConfirm", { name }),
      description: t("templateConfirmDesc"),
      confirmLabel: t("apply"),
      cancelLabel: tActions("cancel"),
    });
    if (yes) run(() => applyWorkflowTemplate(workspaceId, projectId, template));
  };

  // ── Rendering ──────────────────────────────────────────────────────────────

  const list = (values: string[] | undefined, label: (v: string) => string) =>
    (values ?? []).map(label).join(", ");

  const chipText = (rule: WorkflowRuleLite) => {
    switch (rule.kind) {
      case "block":
        return t("chip.block", { count: rule.config.targets?.length ?? 0 });
      case "onlyFrom":
        return t("chip.onlyFrom", { list: list(rule.config.from, nameOf) });
      case "roles":
        return t("chip.roles", { list: list(rule.config.roles, roleName) });
      case "fields":
        return t("chip.fields", {
          list: list(rule.config.fields, (f) =>
            t(`fields.${f as (typeof REQUIRED_FIELDS)[number]}`),
          ),
        });
      default:
        return t(`kinds.${rule.kind}`);
    }
  };

  const ruleChip = (rule: WorkflowRuleLite) => {
    const group = RULE_KINDS[rule.kind].group;
    const own = isOwn(rule);
    const text = chipText(rule);
    const editable = own && needsConfig(rule.kind) && rule.kind !== "block";
    return (
      <span
        key={rule.id}
        className={styles.rule}
        data-group={group}
        data-inherited={own ? undefined : ""}
        title={t(`kinds.${rule.kind}_desc`)}
      >
        <Icon icon={GROUP_ICON[group]} width={12} className={styles.ruleIcon} />
        {editable ? (
          <button
            type="button"
            className={styles.ruleText}
            aria-label={t("edit", { name: text })}
            disabled={isPending}
            onClick={() => editRule(rule)}
          >
            {text}
          </button>
        ) : rule.kind === "block" ? (
          <button
            type="button"
            className={styles.ruleText}
            onClick={() => toggleOpen(rule.status, true)}
          >
            {text}
          </button>
        ) : (
          <span className={styles.ruleText}>{text}</span>
        )}
        {own ? (
          <button
            type="button"
            className={styles.ruleRemove}
            aria-label={t("remove", { name: text })}
            disabled={isPending}
            onClick={() => run(() => deleteWorkflowRule(rule.id))}
          >
            <Icon icon="lucide:x" width={12} />
          </button>
        ) : (
          <span className={styles.ruleScope}>{t("workspace")}</span>
        )}
      </span>
    );
  };

  const toggleOpen = (status: string, force?: boolean) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (force ?? !next.has(status)) next.add(status);
      else next.delete(status);
      return next;
    });

  /** The "Moves on to" chips: allowed, locked here, or locked elsewhere. */
  const moves = (status: WorkflowRuleStatus) => {
    const ownBlock = rules.find(
      (r) => isOwn(r) && r.status === status.id && r.kind === "block",
    );
    const lockedHere = new Set(ownBlock?.config.targets ?? []);
    const others = rules.filter((r) => r !== ownBlock);
    return (
      <div className={styles.moves}>
        <span className={styles.movesLabel}>{t("movesTo")}</span>
        <div className={styles.targets}>
          {statuses
            .filter((s) => s.id !== status.id)
            .map((target) => {
              const here = lockedHere.has(target.id);
              const elsewhere =
                !here && !pathAllowed(status.id, target.id, statuses, others);
              return (
                <button
                  key={target.id}
                  type="button"
                  className={styles.target}
                  data-state={
                    here ? "locked" : elsewhere ? "elsewhere" : undefined
                  }
                  aria-pressed={!here && !elsewhere}
                  title={elsewhere ? t("lockedBy") : undefined}
                  disabled={isPending || elsewhere}
                  onClick={() =>
                    run(() =>
                      setTransitionLocked(
                        workspaceId,
                        projectId,
                        status.id,
                        target.id,
                        !here,
                      ),
                    )
                  }
                >
                  <Icon
                    icon={statusIcon(target)}
                    width={13}
                    color={target.color}
                  />
                  {target.name}
                  {(here || elsewhere) && (
                    <Icon icon="lucide:lock" width={11} />
                  )}
                </button>
              );
            })}
        </div>
        <span className={styles.movesHint}>{t("movesToHint")}</span>
      </div>
    );
  };

  const card = (status: WorkflowRuleStatus) => {
    const own = rules.filter((r) => r.status === status.id);
    const isOpen = open.has(status.id);
    const target = armed ?? dragKind;
    return (
      <li
        key={status.id}
        className={styles.card}
        data-over={over === status.id ? "" : undefined}
        data-armed={armed ? "" : undefined}
        onDragOver={(e) => {
          if (!dragKind) return;
          e.preventDefault();
          if (over !== status.id) setOver(status.id);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null);
        }}
        onDrop={(e) => {
          e.preventDefault();
          const kind = (e.dataTransfer.getData(DRAG_TYPE) ||
            dragKind) as RuleKind | null;
          if (kind) add(kind, status.id);
        }}
      >
        {armed && (
          <button
            type="button"
            className={styles.armedTarget}
            onClick={() => add(armed, status.id)}
          >
            <Icon icon="lucide:plus" width={14} />
            {t("addHere", { name: t(`kinds.${armed}`) })}
          </button>
        )}
        <div className={styles.head}>
          <button
            type="button"
            className={styles.toggle}
            aria-expanded={isOpen}
            onClick={() => toggleOpen(status.id)}
          >
            <Icon
              icon="lucide:chevron-right"
              width={14}
              className={styles.chevron}
            />
            <Icon icon={statusIcon(status)} width={16} color={status.color} />
            <span className={styles.statusName}>{status.name}</span>
          </button>
          <div className={styles.rules}>
            {own.length === 0 ? (
              <span className={styles.free}>{t("free")}</span>
            ) : (
              own.map(ruleChip)
            )}
          </div>
        </div>
        {over === status.id && target && (
          <p className={styles.dropHint}>
            {t("dropHere", { name: t(`kinds.${target}`) })}
          </p>
        )}
        {isOpen && moves(status)}
      </li>
    );
  };

  return (
    <>
      <PageHeader
        divider={false}
        title={t("title")}
        description={t("desc")}
        actions={
          <NativeSelect
            label={t("template")}
            value=""
            disabled={isPending}
            items={[
              { value: "", label: t("templatePick") },
              ...TEMPLATE_KEYS.map((k) => ({
                value: k,
                label: t(`templates.${k}`),
              })),
            ]}
            onChange={(value) => {
              if (value) void applyTemplate(value as TemplateKey);
            }}
          />
        }
      />
      <div className={styles.content} data-pending={isPending ? "" : undefined}>
        {error && (
          <p className={styles.error} role="alert">
            <Icon icon="lucide:circle-alert" width={14} />
            {error}
          </p>
        )}
        {projectId && <p className={styles.hint}>{t("projectHint")}</p>}

        <section className={styles.palette} aria-label={t("palette")}>
          <div className={styles.paletteHead}>
            <span className={styles.paletteTitle}>{t("palette")}</span>
            <span className={styles.paletteHint}>
              {armed
                ? t("armed", { name: t(`kinds.${armed}`) })
                : t("paletteHint")}
            </span>
            {armed && (
              <button
                type="button"
                className={styles.cancel}
                onClick={() => setArmed(null)}
              >
                {t("cancel")}
              </button>
            )}
          </div>
          <div className={styles.groups}>
            {(Object.keys(PALETTE) as RuleGroup[]).map((group) => (
              <div key={group} className={styles.group} data-group={group}>
                <span className={styles.groupLabel}>
                  <Icon icon={GROUP_ICON[group]} width={12} />
                  {t(`groups.${group}`)}
                </span>
                {PALETTE[group].map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    draggable
                    className={styles.block}
                    data-group={group}
                    aria-pressed={armed === kind}
                    title={t(`kinds.${kind}_desc`)}
                    disabled={isPending}
                    onDragStart={(e) => {
                      e.dataTransfer.setData(DRAG_TYPE, kind);
                      e.dataTransfer.effectAllowed = "copy";
                      setDragKind(kind);
                      setArmed(null);
                    }}
                    onDragEnd={() => {
                      setDragKind(null);
                      setOver(null);
                    }}
                    onClick={() => setArmed(armed === kind ? null : kind)}
                  >
                    {t(`kinds.${kind}`)}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </section>

        {STATUS_CATEGORIES.map((category) => {
          const inCategory = statuses.filter((s) => s.category === category);
          if (inCategory.length === 0) return null;
          return (
            <section key={category} className={styles.category}>
              <h3 className={styles.categoryTitle}>
                {tCat(`categories.${category}`)}
              </h3>
              <ul className={styles.cards}>{inCategory.map(card)}</ul>
            </section>
          );
        })}
      </div>
    </>
  );
}
