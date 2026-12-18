"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { SegmentedControl } from "@/components/ui/atoms/SegmentedControl/SegmentedControl";
import { Switch } from "@/components/ui/atoms/Switch/Switch";
import {
  ISSUE_LINK_STYLES,
  ISSUE_LINKS_MAX,
  type IssueLinksConfig,
} from "@/features/issues/widgets/model/issue-widgets";
import { hostOf, normalizeLinkUrl } from "@/lib/richtext/link";
import styles from "./issueWidgetSettings.module.scss";

export function IssueLinksEditor({
  value,
  onChange,
}: {
  value?: IssueLinksConfig;
  onChange: (patch: IssueLinksConfig) => void;
}) {
  const t = useTranslations("issueWidgets");
  /** As typed; only rows with a usable address are stored. */
  const [links, setLinks] = useState(() =>
    (value?.links ?? [{ label: "", url: "" }]).map((link, id) => ({
      ...link,
      id,
    })),
  );

  function editLinks(next: typeof links) {
    setLinks(next);
    onChange({
      links: next.flatMap(({ label, url }) => {
        const normalized = normalizeLinkUrl(url);
        return normalized ? [{ label: label.trim(), url: normalized }] : [];
      }),
    });
  }

  const seen = new Set<string>();
  const state = links.map((link) => {
    const normalized = normalizeLinkUrl(link.url);
    const double = !!normalized && seen.has(normalized);
    if (normalized) seen.add(normalized);
    return { link, normalized, double };
  });
  const move = (index: number, by: -1 | 1) => {
    const next = [...links];
    const [item] = next.splice(index, 1);
    next.splice(index + by, 0, item);
    editLinks(next);
  };
  return (
    <>
      <fieldset className={styles.group}>
        <legend className={styles.label}>{t("name_links")}</legend>
        {state.map(({ link, normalized, double }, index) => {
          const change = (patch: Partial<typeof link>) =>
            editLinks(
              links.map((other) =>
                other.id === link.id ? { ...other, ...patch } : other,
              ),
            );
          const typed = !!link.url.trim();
          return (
            <div key={link.id} className={styles.linkRow}>
              <div className={styles.link}>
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
                  aria-invalid={(typed && !normalized) || double}
                  onChange={(event) => change({ url: event.target.value })}
                  // "figma.com" becomes the address that is stored.
                  onBlur={() => normalized && change({ url: normalized })}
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
              <div className={styles.linkCheck}>
                {typed ? (
                  normalized && !double ? (
                    <span data-ok>
                      <Icon icon="lucide:circle-check" width={13} />
                      {t("linkOk", { host: hostOf(normalized) })}
                    </span>
                  ) : (
                    <span data-bad>
                      <Icon icon="lucide:circle-alert" width={13} />
                      {t(normalized ? "linkDouble" : "linkBad")}
                    </span>
                  )
                ) : (
                  <span>{t("linkNoLabel")}</span>
                )}
                {links.length > 1 && (
                  <span className={styles.linkMove}>
                    <Button
                      variant="ghost"
                      size="sm"
                      type="button"
                      disabled={index === 0}
                      aria-label={t("linkUp")}
                      title={t("linkUp")}
                      onClick={() => move(index, -1)}
                      icon={<Icon icon="lucide:chevron-up" width={14} />}
                    />
                    <Button
                      variant="ghost"
                      size="sm"
                      type="button"
                      disabled={index === links.length - 1}
                      aria-label={t("linkDown")}
                      title={t("linkDown")}
                      onClick={() => move(index, 1)}
                      icon={<Icon icon="lucide:chevron-down" width={14} />}
                    />
                  </span>
                )}
              </div>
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
      <fieldset className={styles.group}>
        <legend className={styles.label}>{t("linkStyle")}</legend>
        <SegmentedControl
          fill
          value={value?.linkStyle ?? "tiles"}
          items={ISSUE_LINK_STYLES.map((style) => ({
            value: style,
            label: t(`linkStyle_${style}`),
          }))}
          onChange={(option) => {
            const style = ISSUE_LINK_STYLES.find((style) => style === option);
            if (style)
              onChange({ linkStyle: style === "tiles" ? undefined : style });
          }}
        />
      </fieldset>
    </>
  );
}

export function IssueLinksOptions({
  config,
  onChange,
}: {
  config: IssueLinksConfig;
  onChange: (patch: IssueLinksConfig) => void;
}) {
  const t = useTranslations("issueWidgets");
  return (
    <fieldset className={styles.group}>
      <Switch
        checked={!config.noFavicon}
        // On is the default, so only off is stored.
        onChange={(on) => onChange({ noFavicon: on ? undefined : true })}
        label={t("linkFavicon")}
      />
      {!config.noFavicon && (
        <p className={styles.noticeHint}>{t("linkFaviconHint")}</p>
      )}
      <Switch
        checked={config.linkHost ?? false}
        onChange={(on) => onChange({ linkHost: on || undefined })}
        label={t("linkHost")}
      />
    </fieldset>
  );
}
