"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import type { CSSProperties } from "react";
import type { IssueLinksConfig } from "@/features/issues/widgets/model/issue-widgets";
import {
  IssueLinksEditor,
  IssueLinksOptions,
} from "@/features/issues/widgets/settings/IssueLinksSettings";
import { faviconOf, hostOf } from "@/lib/richtext/link";
import bodyStyles from "./issueExtraWidget.module.scss";

function sampleIssueLinks(
  label: (key: "sampleLink_1" | "sampleLink_2") => string,
): IssueLinksConfig {
  return {
    links: (["sampleLink_1", "sampleLink_2"] as const).map((key) => ({
      label: label(key),
      url: "https://example.com/",
    })),
  };
}

/**
 * The layout's links: tiles, rows or chips, each with its site's icon (the
 * site's `/favicon.ico`, fetched by this server via `/api/favicon`, with a
 * globe where it has none) and, if asked,
 * its address under the name. Only plain web addresses get here — the
 * schema drops anything else — and every one opens in a tab of its own.
 */
function IssueLinks({ config }: { config?: IssueLinksConfig }) {
  const t = useTranslations("issueWidgets");
  const links = config?.links;
  if (!links?.length)
    return (
      <p className={bodyStyles.empty} data-widget-empty>
        {t("setUp")}
      </p>
    );
  const style = config?.linkStyle ?? "tiles";
  return (
    <ul className={bodyStyles.links} data-style={style}>
      {links.map((link, index) => {
        const host = hostOf(link.url);
        const favicon = config?.noFavicon ? null : faviconOf(link.url);
        return (
          // Two links may well share an address.
          // biome-ignore lint/suspicious/noArrayIndexKey: a static list
          <li key={index}>
            <a
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              title={t("linkOpens", { host })}
            >
              {!config?.noFavicon && (
                <span
                  className={bodyStyles.linkIcon}
                  // The favicon lies over the globe: where a site has none
                  // the globe stays.
                  style={
                    favicon
                      ? ({ "--favicon": `url("${favicon}")` } as CSSProperties)
                      : undefined
                  }
                  aria-hidden="true"
                />
              )}
              <span className={bodyStyles.linkText}>
                <b>{link.label || host}</b>
                {config?.linkHost && link.label && <small>{host}</small>}
              </span>
              <Icon
                icon="lucide:arrow-up-right"
                width={14}
                aria-hidden="true"
              />
            </a>
          </li>
        );
      })}
    </ul>
  );
}

export const issueLinksView = {
  render: ({ config }: { config?: IssueLinksConfig }) => (
    <IssueLinks config={config} />
  ),
  sample: sampleIssueLinks,
  Settings: IssueLinksEditor,
  Options: IssueLinksOptions,
};
