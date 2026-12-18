"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { SegmentContent } from "@/components/ui/atoms/SegmentedControl/SegmentContent";
import { SegmentedControl } from "@/components/ui/atoms/SegmentedControl/SegmentedControl";
import { Switch } from "@/components/ui/atoms/Switch/Switch";
import type { IssueComposerData } from "@/features/issues/types";
import { NOTICE_NOBODY } from "@/features/issues/widgets/model/issue-notice";
import {
  ISSUE_NOTE_MAX,
  ISSUE_NOTICE_BUTTON_MAX,
  ISSUE_NOTICE_FLAG_RULES,
  ISSUE_NOTICE_HEADLINE_MAX,
  ISSUE_NOTICE_ICONS,
  ISSUE_NOTICE_RULES_MAX,
  ISSUE_NOTICE_TONES,
  ISSUE_NOTICE_VALUE_RULES,
  type IssueNoticeRule,
  type IssueNoticeRuleKind,
  type IssueWidgetConfig,
  isIssueNoticeValueRule,
  NOTICE_TONE_ICONS,
} from "@/features/issues/widgets/model/issue-widgets";
import { hostOf, normalizeLinkUrl } from "@/lib/richtext/link";
import { fullName } from "@/lib/utils/string";
import styles from "./issueWidgetSettings.module.scss";

interface Props {
  config: IssueWidgetConfig;
  set: (patch: IssueWidgetConfig) => void;
  /** To pick values from; without it a rule can only be a yes-or-no fact. */
  data: IssueComposerData | undefined;
  /** A new notice is there to be written: straight into its text, once. */
  focusText: (element: HTMLTextAreaElement | null) => void;
  /** What is written and how it looks, or what is rarely needed (when,
   *  button, end). Both without it; the view is the caller's. */
  part?: "main" | "more";
}

interface Choice {
  id: string;
  name: string;
  color?: string;
}

/** The notice's content and when it shows. */
export function NoticeSettings({ config, set, data, focusText, part }: Props) {
  const t = useTranslations("issueWidgets");
  const rules = config.rules ?? [];
  const tone = config.tone ?? "info";
  const length = config.text?.length ?? 0;
  // As typed; the button is stored only with a name and a usable address.
  const [buttonLabel, setButtonLabel] = useState(config.button?.label ?? "");
  const [buttonUrl, setButtonUrl] = useState(config.button?.url ?? "");
  const normalizedUrl = normalizeLinkUrl(buttonUrl);
  const urlTyped = !!buttonUrl.trim();
  const storeButton = (label: string, url: string) => {
    const normalized = normalizeLinkUrl(url);
    set({
      button:
        label.trim() && normalized
          ? { label: label.trim(), url: normalized }
          : undefined,
    });
  };

  const choicesFor = (
    field: (typeof ISSUE_NOTICE_VALUE_RULES)[number],
  ): Choice[] => {
    if (!data) return [];
    const person = (member: IssueComposerData["members"][number]) => ({
      id: member.id,
      name: fullName(member),
    });
    switch (field) {
      case "status":
        return data.statuses.map(({ id, name, color }) => ({
          id,
          name,
          color,
        }));
      case "priority":
        return data.priorities.map(({ id, name, color }) => ({
          id: String(id),
          name,
          color,
        }));
      case "type":
        return data.issueTypes.map(({ id, name, color }) => ({
          id,
          name,
          color,
        }));
      case "assignee":
        return [
          { id: NOTICE_NOBODY, name: t("ruleNobody") },
          ...data.members.map(person),
        ];
      case "reporter":
        return data.members.map(person);
      case "label":
        return data.labels.map(({ id, name, color }) => ({ id, name, color }));
    }
  };

  const setRules = (next: IssueNoticeRule[]) =>
    set({
      rules: next,
      // One rule has nothing to be "any" of.
      ...(next.length < 2 && { matchAny: undefined }),
    });
  const change = (index: number, patch: Partial<IssueNoticeRule>) =>
    setRules(
      rules.map((rule, i) => {
        if (i !== index) return rule;
        const next = { ...rule, ...patch };
        // Facts have no values to keep.
        return isIssueNoticeValueRule(next.field)
          ? next
          : { field: next.field, ...(next.not && { not: true as const }) };
      }),
    );

  const segmented = <T extends string>(
    current: T,
    options: readonly T[],
    name: (option: T) => string,
    pick: (option: T) => void,
  ) => (
    <SegmentedControl
      fill
      value={current}
      onChange={(next) => {
        const option = options.find((o) => o === next);
        if (option) pick(option);
      }}
      items={options.map((option) => ({ value: option, label: name(option) }))}
    />
  );

  const symbols = [
    NOTICE_TONE_ICONS[tone],
    ...ISSUE_NOTICE_ICONS.filter((icon) => icon !== NOTICE_TONE_ICONS[tone]),
  ];

  return (
    <>
      {part !== "more" && (
        <>
          <label className={styles.group}>
            <span className={styles.label}>{t("noticeHeadline")}</span>
            <input
              className={styles.input}
              value={config.headline ?? ""}
              maxLength={ISSUE_NOTICE_HEADLINE_MAX}
              placeholder={t("noticeHeadlinePlaceholder")}
              onChange={(event) => set({ headline: event.target.value })}
            />
          </label>

          <label className={styles.group}>
            <span className={styles.label}>{t("text")}</span>
            <textarea
              className={`${styles.input} ${styles.noteInput}`}
              rows={5}
              maxLength={ISSUE_NOTE_MAX}
              placeholder={t("notePlaceholder")}
              ref={focusText}
              value={config.text ?? ""}
              onChange={(event) => set({ text: event.target.value })}
            />
            <span className={styles.noteFoot}>
              <span>{t("noteFormatHint")}</span>
              <span data-full={length >= ISSUE_NOTE_MAX || undefined}>
                {length} / {ISSUE_NOTE_MAX}
              </span>
            </span>
          </label>

          <fieldset className={styles.group}>
            <legend className={styles.label}>{t("noticeTone")}</legend>
            {segmented(
              tone,
              ISSUE_NOTICE_TONES,
              (option) => t(`tone_${option}`),
              (next) => set({ tone: next === "info" ? undefined : next }),
            )}
          </fieldset>

          <fieldset className={styles.group}>
            <legend className={styles.label}>{t("noteIcon")}</legend>
            <div className={styles.icons}>
              {symbols.map((icon, index) => (
                <button
                  key={icon}
                  type="button"
                  className={styles.iconChoice}
                  aria-pressed={(config.noteIcon ?? symbols[0]) === icon}
                  aria-label={icon.replace("lucide:", "")}
                  title={icon.replace("lucide:", "")}
                  // The tone's own symbol is the default, so it isn't stored.
                  onClick={() =>
                    set({ noteIcon: index === 0 ? undefined : icon })
                  }
                >
                  <Icon icon={icon} width={16} />
                </button>
              ))}
            </div>
          </fieldset>
        </>
      )}

      {part !== "main" && (
        <>
          <fieldset className={styles.group}>
            <legend className={styles.label}>{t("noticeWhen")}</legend>
            {segmented(
              rules.length ? "rules" : "always",
              ["always", "rules"] as const,
              (option) => t(`when_${option}`),
              (next) =>
                next === "always"
                  ? set({ rules: undefined, matchAny: undefined })
                  : set({ rules: [{ field: "status", values: [] }] }),
            )}

            <SegmentContent>
              {rules.length > 1 && (
                <div className={styles.noticeMatch}>
                  <span>{t("matchHint")}</span>
                  {segmented(
                    config.matchAny ? "any" : "all",
                    ["all", "any"] as const,
                    (option) => t(option === "all" ? "matchAll" : "matchAny"),
                    (next) =>
                      set({ matchAny: next === "any" ? true : undefined }),
                  )}
                </div>
              )}
              {rules.map((rule, index) => {
                const valued = isIssueNoticeValueRule(rule.field);
                const choices = isIssueNoticeValueRule(rule.field)
                  ? choicesFor(rule.field)
                  : [];
                const picked = rule.values ?? [];
                return (
                  // The list is edited in place and has no identity beyond its
                  // position.
                  // biome-ignore lint/suspicious/noArrayIndexKey: see above
                  <div key={index} className={styles.noticeRule}>
                    <div className={styles.noticeRuleHead}>
                      <select
                        className={styles.input}
                        value={rule.field}
                        aria-label={t("noticeWhen")}
                        onChange={(event) =>
                          change(index, {
                            field: event.target.value as IssueNoticeRuleKind,
                            values: [],
                          })
                        }
                      >
                        <optgroup label={t("ruleValues")}>
                          {ISSUE_NOTICE_VALUE_RULES.map((field) => (
                            <option key={field} value={field}>
                              {t(`rule_${field}`)}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label="·">
                          {ISSUE_NOTICE_FLAG_RULES.map((field) => (
                            <option key={field} value={field}>
                              {t(`rule_${field}`)}
                            </option>
                          ))}
                        </optgroup>
                      </select>
                      <Switch
                        checked={!!rule.not}
                        onChange={(on) =>
                          change(index, { not: on || undefined })
                        }
                        label={t("ruleNot")}
                      />
                      <Button
                        variant="ghost"
                        size="sm"
                        type="button"
                        aria-label={t("removeRule")}
                        title={t("removeRule")}
                        onClick={() =>
                          setRules(rules.filter((_, i) => i !== index))
                        }
                        icon={
                          <Icon icon="lucide:x" width={14} aria-hidden="true" />
                        }
                      />
                    </div>
                    {valued && (
                      <>
                        <div className={styles.noticeValues}>
                          {choices.map((choice) => (
                            <button
                              key={choice.id}
                              type="button"
                              className={styles.noticeValue}
                              aria-pressed={picked.includes(choice.id)}
                              onClick={() =>
                                change(index, {
                                  values: picked.includes(choice.id)
                                    ? picked.filter((id) => id !== choice.id)
                                    : [...picked, choice.id],
                                })
                              }
                            >
                              {choice.color && (
                                <i style={{ background: choice.color }} />
                              )}
                              {choice.name}
                            </button>
                          ))}
                        </div>
                        {!picked.length && (
                          <p className={styles.noticeWarn}>
                            {t("ruleNoValues")}
                          </p>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
              {rules.length > 0 && rules.length < ISSUE_NOTICE_RULES_MAX && (
                <Button
                  variant="text"
                  size="sm"
                  type="button"
                  className={styles.noticeAdd}
                  onClick={() =>
                    setRules([...rules, { field: "status", values: [] }])
                  }
                  icon={
                    <Icon icon="lucide:plus" width={14} aria-hidden="true" />
                  }
                >
                  {t("addRule")}
                </Button>
              )}
            </SegmentContent>
          </fieldset>

          <fieldset className={styles.group}>
            <legend className={styles.label}>{t("noticeOptions")}</legend>
            <Switch
              checked={config.dismissible ?? false}
              onChange={(on) => set({ dismissible: on || undefined })}
              label={t("noticeDismissible")}
            />
            {config.dismissible && (
              <p className={styles.noticeHint}>{t("noticeDismissibleHint")}</p>
            )}
            <Switch
              checked={config.openOnly ?? false}
              onChange={(on) => set({ openOnly: on || undefined })}
              label={t("noticeOpenOnly")}
            />
          </fieldset>

          <label className={styles.group}>
            <span className={styles.label}>{t("noticeUntil")}</span>
            <input
              type="date"
              className={styles.input}
              value={config.until ?? ""}
              onChange={(event) =>
                set({ until: event.target.value || undefined })
              }
            />
          </label>

          <fieldset className={styles.group}>
            <legend className={styles.label}>{t("noticeButton")}</legend>
            <input
              className={styles.input}
              value={buttonLabel}
              maxLength={ISSUE_NOTICE_BUTTON_MAX}
              placeholder={t("noticeButtonLabel")}
              onChange={(event) => {
                setButtonLabel(event.target.value);
                storeButton(event.target.value, buttonUrl);
              }}
            />
            <input
              className={styles.input}
              value={buttonUrl}
              placeholder={t("noticeButtonUrl")}
              inputMode="url"
              aria-invalid={urlTyped && !normalizedUrl}
              onChange={(event) => {
                setButtonUrl(event.target.value);
                storeButton(buttonLabel, event.target.value);
              }}
              // "example.com" becomes the address that is stored.
              onBlur={() => normalizedUrl && setButtonUrl(normalizedUrl)}
            />
            {urlTyped &&
              (normalizedUrl ? (
                <p className={styles.noticeOk}>
                  <Icon
                    icon="lucide:circle-check"
                    width={13}
                    aria-hidden="true"
                  />
                  {t("linkOk", { host: hostOf(normalizedUrl) })}
                  {!buttonLabel.trim() && ` · ${t("noticeButtonNeedsLabel")}`}
                </p>
              ) : (
                <p className={styles.noticeBad}>
                  <Icon
                    icon="lucide:circle-alert"
                    width={13}
                    aria-hidden="true"
                  />
                  {t("linkBad")}
                </p>
              ))}
          </fieldset>
        </>
      )}
    </>
  );
}
