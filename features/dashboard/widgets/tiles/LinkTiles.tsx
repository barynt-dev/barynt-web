"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import type { WidgetData } from "@/features/dashboard/widgets/types";
import {
  LINK_ICON_DEFAULT,
  linkKey,
  pickShortcuts,
  type ShortcutChoice,
  type ShortcutLink,
} from "@/features/dashboard/widgets/widgets";
import { Link } from "@/i18n/navigation";
import { WidgetFooterLink } from "./shared";
import styles from "./widget.module.scss";

export function Shortcuts({
  data,
  chosen,
  links = [],
}: {
  data: Extract<WidgetData, { type: "shortcuts" }>;
  chosen: ShortcutChoice[] | undefined;
  links?: ShortcutLink[];
}) {
  const t = useTranslations("widgets");
  // The app's places and the widget's own external links (BARY-182), in
  // one order.
  const items = pickShortcuts(
    [
      ...data.items.map((item) => ({
        ...item,
        label: t(`shortcut_${item.key}`),
        external: false,
      })),
      ...links.map((link) => ({
        key: linkKey(link.id),
        default: true,
        icon: link.icon ?? LINK_ICON_DEFAULT,
        href: link.url,
        label: link.label,
        external: true,
      })),
    ],
    chosen,
  );
  if (items.length === 0) {
    return <div className={styles.empty}>{t("noShortcuts")}</div>;
  }
  return (
    <nav className={styles.shortcuts} aria-label={t("type_shortcuts")}>
      {items.map((item) =>
        item.external ? (
          <a
            key={item.key}
            href={item.href}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.shortcut}
            data-external
          >
            <Icon icon={item.icon} width={18} />
            <span title={item.label}>{item.label}</span>
          </a>
        ) : (
          <Link key={item.key} href={item.href} className={styles.shortcut}>
            <Icon icon={item.icon} width={18} />
            <span title={item.label}>{item.label}</span>
          </Link>
        ),
      )}
    </nav>
  );
}

function Links({ data }: { data: Extract<WidgetData, { type: "links" }> }) {
  const t = useTranslations("widgets");
  return (
    <>
      {data.links.length === 0 ? (
        <div className={styles.empty}>{t("noLinks")}</div>
      ) : (
        <div className={styles.chips}>
          {data.links.map((link) => (
            <a
              key={link.id}
              href={link.url}
              target="_blank"
              rel="noreferrer"
              className={styles.chip}
            >
              <Icon icon="lucide:external-link" width={12} />
              <span title={link.label}>{link.label}</span>
            </a>
          ))}
        </div>
      )}
      <WidgetFooterLink href={data.href} label={t("manage")} />
    </>
  );
}

export const dashboardLinksView = {
  render: ({ data }: { data: Extract<WidgetData, { type: "links" }> }) => (
    <Links data={data} />
  ),
  sample: (): Extract<WidgetData, { type: "links" }> => ({
    type: "links",
    links: [
      { id: "s-k1", label: "Docs", url: "#" },
      { id: "s-k2", label: "GitHub", url: "#" },
      { id: "s-k3", label: "Figma", url: "#" },
      { id: "s-k4", label: "Slack", url: "#" },
    ],
    href: null,
  }),
};
