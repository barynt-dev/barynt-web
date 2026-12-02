"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { SegmentedControl } from "@/components/ui/atoms/SegmentedControl/SegmentedControl";
import { Switch } from "@/components/ui/atoms/Switch/Switch";
import {
  normalizeEmbedUrl,
  normalizeLinkUrl,
} from "@/features/dashboard/widgets";
import {
  ISSUE_BANNER_WARNINGS,
  ISSUE_BLOCKER_VIEWS,
  ISSUE_COMMENT_REPLIES,
  ISSUE_COMMENT_VIEWS,
  ISSUE_DIVIDER_LINES,
  ISSUE_DIVIDER_SPACINGS,
  ISSUE_EMBED_KINDS,
  ISSUE_KPI_METRICS,
  ISSUE_LABEL_LOOKS,
  ISSUE_LABEL_SHAPES,
  ISSUE_LABEL_SIZES,
  ISSUE_LABEL_SYMBOLS,
  ISSUE_LINKS_MAX,
  ISSUE_LIST_SOURCES,
  ISSUE_LIST_STYLES,
  ISSUE_NOTE_MAX,
  type IssueCustomKind,
  type IssueInsight,
  type IssueWidgetConfig,
  issueCommentView,
  issueListStyle,
} from "@/features/issues/issue-widgets";
import issueStyles from "../../issueDetail.module.scss";
import styles from "./issueWidgetSettings.module.scss";

interface Props {
  kind:
    | IssueCustomKind
    | IssueInsight
    | "title"
    | "attachments"
    | "comments"
    | "labels"
    | "description"
    | "details"
    | "divider"
    | "subIssues"
    | "relations";
  value: IssueWidgetConfig | undefined;
  /** Only the keys that changed. */
  onChange: (patch: IssueWidgetConfig) => void;
}

/** The part of a widget's settings that is its content. */
export function IssueWidgetContent({ kind, value, onChange }: Props) {
  const t = useTranslations("issueWidgets");
  // The modal keeps its own copy, as the settings around it do.
  const [config, setConfig] = useState<IssueWidgetConfig>(value ?? {});
  const [url, setUrl] = useState(value?.url ?? "");
  /** As typed; only rows with a usable address are stored. */
  const [links, setLinks] = useState(() =>
    (value?.links ?? [{ label: "", url: "" }]).map((link, id) => ({
      ...link,
      id,
    })),
  );

  function set(patch: IssueWidgetConfig) {
    setConfig((current) => ({ ...current, ...patch }));
    onChange(patch);
  }

  function editLinks(next: typeof links) {
    setLinks(next);
    onChange({
      links: next.flatMap(({ label, url }) => {
        const normalized = normalizeLinkUrl(url);
        return normalized ? [{ label: label.trim(), url: normalized }] : [];
      }),
    });
  }

  const choice = <T extends string>(
    label: string,
    current: T,
    options: readonly T[],
    name: (option: T) => string,
    pick: (option: T) => void,
  ) => (
    <fieldset className={styles.group}>
      <legend className={styles.label}>{label}</legend>
      <SegmentedControl
        variant="surface"
        value={current}
        onChange={(next) => {
          const option = options.find((option) => option === next);
          if (option) pick(option);
        }}
        items={options.map((option) => ({
          value: option,
          label: name(option),
        }))}
      />
    </fieldset>
  );

  switch (kind) {
    case "divider":
      return (
        <>
          <fieldset className={styles.group}>
            <legend className={styles.label}>{t("line")}</legend>
            <div className={styles.lines}>
              {ISSUE_DIVIDER_LINES.map((line) => (
                <button
                  key={line}
                  type="button"
                  className={styles.lineChoice}
                  aria-pressed={(config.line ?? "solid") === line}
                  // Solid is the default, so it isn't stored.
                  onClick={() =>
                    set({ line: line === "solid" ? undefined : line })
                  }
                >
                  {/* The line as the issue draws it. */}
                  <span
                    className={issueStyles.issueDivider}
                    data-line={line}
                    aria-hidden="true"
                  />
                  {t(`line_${line}`)}
                </button>
              ))}
            </div>
          </fieldset>
          {choice(
            t("spacing"),
            config.spacing ?? "tight",
            ISSUE_DIVIDER_SPACINGS,
            (option) => t(`spacing_${option}`),
            // Tight is the default, so it isn't stored.
            (spacing) =>
              set({ spacing: spacing === "tight" ? undefined : spacing }),
          )}
        </>
      );
    case "title":
      return (
        <fieldset className={styles.group}>
          <legend className={styles.label}>{t("show")}</legend>
          {(["path", "progress"] as const).map((extra) => (
            <Switch
              key={extra}
              checked={config[extra] ?? false}
              // Off is the default, so it isn't stored.
              onChange={(on) => set({ [extra]: on || undefined })}
              label={t(`show_${extra}`)}
            />
          ))}
        </fieldset>
      );
    case "blockers":
    case "parent":
      return (
        <>
          {choice(
            t("view"),
            ISSUE_BLOCKER_VIEWS.find((view) => view === config.view) ?? "card",
            ISSUE_BLOCKER_VIEWS,
            (option) => t(`view_${option}`),
            // The card is the default, so it isn't stored.
            (view) => set({ view: view === "card" ? undefined : view }),
          )}
          {config.view !== "banner" &&
            choice(
              t("listView"),
              issueListStyle(config),
              ISSUE_LIST_STYLES,
              (option) => t(`list_${option}`),
              // Modern is the default, so it isn't stored; neither is an
              // older classic list kept in `view`.
              (style) =>
                set({ list: style === "classic" ? "classic" : undefined }),
            )}
          {kind === "blockers" &&
            config.view === "banner" &&
            choice(
              t("warn"),
              config.warn ?? "both",
              ISSUE_BANNER_WARNINGS,
              (option) => t(`warn_${option}`),
              (warn) => set({ warn: warn === "both" ? undefined : warn }),
            )}
        </>
      );
    case "comments": {
      const feed = issueCommentView(config);
      const view = config.view === "card" ? "card" : "standard";
      // Both are written together, so an older list kept in `view` survives
      // a change of the card.
      const pick = (next: typeof view, list: typeof feed) =>
        set({
          view: next === "card" ? "card" : undefined,
          feed: list === "threads" ? undefined : list,
        });
      return (
        <>
          {choice(
            t("view"),
            view,
            ["standard", "card"] as const,
            (option) => t(`view_${option}`),
            (next) => pick(next, feed),
          )}
          {choice(
            t("commentView"),
            feed,
            ISSUE_COMMENT_VIEWS,
            (option) => t(`view_${option}`),
            (list) => pick(view, list),
          )}
          {choice(
            t("replies"),
            config.replies ?? "last",
            ISSUE_COMMENT_REPLIES,
            (option) => t(`replies_${option}`),
            (replies) =>
              set({ replies: replies === "last" ? undefined : replies }),
          )}
          <div className={styles.group}>
            <Switch
              checked={!config.fullText}
              onChange={(on) => set({ fullText: on ? undefined : true })}
              label={t("clampLong")}
            />
          </div>
        </>
      );
    }
    case "labels":
      return (
        <>
          {choice(
            t("view"),
            config.view === "card" ? "card" : "standard",
            ["standard", "card"] as const,
            (option) => t(`view_${option}`),
            (view) => set({ view: view === "card" ? "card" : undefined }),
          )}
          {choice(
            t("labelLook"),
            config.look ?? "tint",
            ISSUE_LABEL_LOOKS,
            (option) => t(`look_${option}`),
            // Tinted is the default, so it isn't stored.
            (look) => set({ look: look === "tint" ? undefined : look }),
          )}
          {choice(
            t("labelShape"),
            config.shape ?? "round",
            ISSUE_LABEL_SHAPES,
            (option) => t(`shape_${option}`),
            // Round is the default, so it isn't stored.
            (shape) => set({ shape: shape === "round" ? undefined : shape }),
          )}
          {choice(
            t("labelSize"),
            config.chipSize ?? "medium",
            ISSUE_LABEL_SIZES,
            (option) => t(`size_${option}`),
            // Medium is the default, so it isn't stored.
            (chipSize) =>
              set({ chipSize: chipSize === "medium" ? undefined : chipSize }),
          )}
          {choice(
            t("labelSymbol"),
            config.symbol ?? "none",
            ISSUE_LABEL_SYMBOLS,
            (option) => t(`symbol_${option}`),
            (symbol) => set({ symbol: symbol === "none" ? undefined : symbol }),
          )}
        </>
      );
    case "attachments":
    case "description":
    case "details":
      return choice(
        t("view"),
        config.view === "card" ? "card" : "standard",
        ["standard", "card"] as const,
        (option) => t(`view_${option}`),
        // The plain rows are what they are without asking: not stored.
        (view) => set({ view: view === "card" ? "card" : undefined }),
      );
    case "subIssues":
    case "relations": {
      const list = issueListStyle(config);
      const view = config.view === "card" ? "card" : "standard";
      // Both are written together, so an older classic list kept in `view`
      // survives a change of the card. What they are without asking isn't
      // stored.
      const pick = (next: typeof view, style: typeof list) =>
        set({
          view: next === "card" ? "card" : undefined,
          list: style === "classic" ? "classic" : undefined,
        });
      return (
        <>
          {choice(
            t("view"),
            view,
            ["standard", "card"] as const,
            (option) => t(`view_${option}`),
            (next) => pick(next, list),
          )}
          {choice(
            t("listView"),
            list,
            ISSUE_LIST_STYLES,
            (option) => t(`list_${option}`),
            (style) => pick(view, style),
          )}
        </>
      );
    }
    case "note":
      return (
        <label className={styles.group}>
          <span className={styles.label}>{t("text")}</span>
          <textarea
            className={styles.input}
            rows={6}
            maxLength={ISSUE_NOTE_MAX}
            value={config.text ?? ""}
            onChange={(event) => set({ text: event.target.value })}
          />
        </label>
      );
    case "links":
      return (
        <fieldset className={styles.group}>
          <legend className={styles.label}>{t("name_links")}</legend>
          {links.map((link) => {
            const change = (patch: Partial<typeof link>) =>
              editLinks(
                links.map((other) =>
                  other.id === link.id ? { ...other, ...patch } : other,
                ),
              );
            return (
              <div key={link.id} className={styles.link}>
                <input
                  className={styles.input}
                  value={link.label}
                  maxLength={60}
                  placeholder={t("linkLabel")}
                  aria-label={t("linkLabel")}
                  onChange={(event) => change({ label: event.target.value })}
                />
                <input
                  className={styles.input}
                  value={link.url}
                  inputMode="url"
                  placeholder={t("linkUrl")}
                  aria-label={t("linkUrl")}
                  aria-invalid={!!link.url && !normalizeLinkUrl(link.url)}
                  onChange={(event) => change({ url: event.target.value })}
                />
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<Icon icon="lucide:x" width={14} />}
                  aria-label={t("removeLink")}
                  title={t("removeLink")}
                  onClick={() =>
                    editLinks(links.filter((other) => other.id !== link.id))
                  }
                />
              </div>
            );
          })}
          {links.length < ISSUE_LINKS_MAX && (
            <Button
              variant="outline"
              size="sm"
              icon={<Icon icon="lucide:plus" width={14} />}
              onClick={() =>
                setLinks([
                  ...links,
                  {
                    label: "",
                    url: "",
                    id: Math.max(-1, ...links.map(({ id }) => id)) + 1,
                  },
                ])
              }
            >
              {t("addLink")}
            </Button>
          )}
        </fieldset>
      );
    case "embed":
      return (
        <>
          <label className={styles.group}>
            <span className={styles.label}>{t("embedUrl")}</span>
            <input
              className={styles.input}
              value={url}
              inputMode="url"
              placeholder="https://"
              aria-invalid={!!url && !normalizeEmbedUrl(url)}
              onChange={(event) => {
                setUrl(event.target.value);
                onChange({
                  url: normalizeEmbedUrl(event.target.value) ?? undefined,
                });
              }}
            />
            {url && !normalizeEmbedUrl(url) && (
              <span className={styles.error}>{t("badUrl")}</span>
            )}
          </label>
          {choice(
            t("embedKind"),
            config.embed ?? "website",
            ISSUE_EMBED_KINDS,
            (option) => t(`embed_${option}`),
            (embed) => set({ embed }),
          )}
        </>
      );
    case "issues":
      return choice(
        t("source"),
        config.source ?? "labels",
        ISSUE_LIST_SOURCES,
        (option) => t(`source_${option}`),
        (source) => set({ source }),
      );
    case "kpi":
      return choice(
        t("metric"),
        config.metric ?? "open",
        ISSUE_KPI_METRICS,
        (option) => t(`pick_${option}`),
        (metric) => set({ metric }),
      );
    default:
      return null;
  }
}
