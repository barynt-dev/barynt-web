"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { SegmentedControl } from "@/components/ui/atoms/SegmentedControl/SegmentedControl";
import {
  normalizeEmbedUrl,
  normalizeLinkUrl,
} from "@/features/dashboard/widgets";
import {
  ISSUE_BLOCKER_VIEWS,
  ISSUE_EMBED_KINDS,
  ISSUE_KPI_METRICS,
  ISSUE_LINKS_MAX,
  ISSUE_LIST_SOURCES,
  ISSUE_NOTE_MAX,
  type IssueCustomKind,
  type IssueInsight,
  type IssueWidgetConfig,
} from "@/features/issues/issue-widgets";
import styles from "./issueWidgetSettings.module.scss";

interface Props {
  kind: IssueCustomKind | IssueInsight | "subIssues" | "relations";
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
    case "blockers":
      return choice(
        t("view"),
        config.view ?? "card",
        ISSUE_BLOCKER_VIEWS,
        (option) => t(`view_${option}`),
        // The card is the default, so it isn't stored.
        (view) => set({ view: view === "card" ? undefined : view }),
      );
    case "subIssues":
    case "relations":
      return choice(
        t("view"),
        config.view === "card" || config.view === "table"
          ? config.view
          : "list",
        ["list", "table", "card"] as const,
        (option) => t(option === "list" ? "view_modern" : `view_${option}`),
        // The modern list is what they are without asking: not stored.
        (view) => set({ view: view === "list" ? undefined : view }),
      );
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
