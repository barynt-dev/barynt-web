"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { InlinePicker } from "@/components/ui/atoms/InlinePicker/InlinePicker";
import { SelectMenu } from "@/components/ui/atoms/SelectMenu/SelectMenu";
import { ISSUE_GROUP_ICONS } from "@/features/issues/field-icons";
import { ISSUE_LAYOUT_TAB_NAME_MAX } from "@/features/issues/issue-layout";
import styles from "./issueWidgetSettings.module.scss";

export interface TabWidget {
  field: string;
  name: string;
  icon: string;
}

export interface TabEntry {
  id: string;
  /** The name it has without one of its own. */
  placeholder: string;
  name: string;
  /** Its own symbol, if it has one. */
  icon?: string;
  /** The symbol it has without one of its own: its field's. */
  defaultIcon: string;
  widgets: TabWidget[];
}

/** What a tab group's settings change about its tabs. Every change goes to
 *  the layout; `read` gives the tabs as they are now. */
export interface TabsManager {
  read: () => { tabs: TabEntry[]; addable: TabWidget[] };
  rename: (tab: string, name: string) => void;
  /** `undefined` returns the tab to its field's symbol. */
  setIcon: (tab: string, icon: string | undefined) => void;
  moveTab: (tab: string, by: -1 | 1) => void;
  addWidget: (tab: string, field: string) => void;
  removeWidget: (field: string) => void;
  addTab: (field: string) => void;
  /** A widget's own settings, in place of the group's. */
  openWidget: (field: string) => void;
}

/**
 * A tab group's tabs, each a small card: its name to type over, its place
 * in the bar, and the widgets in it as chips — one to add more, a cross on
 * each to take it out. Below, a new tab from any widget on the page.
 *
 * The settings window is rendered outside the issue, so it reads the tabs
 * again after each change (once the layout has redrawn) instead of keeping
 * a copy of the layout's rules.
 */
export function IssueTabManager({
  manage,
  icons,
}: {
  manage: TabsManager;
  /** Whether the bar shows symbols: only then can a tab pick its own. */
  icons: boolean;
}) {
  const t = useTranslations("issueLayout");
  const [model, setModel] = useState(manage.read);
  // Typed names stay as typed: reading them back would move the cursor.
  const [names, setNames] = useState<Record<string, string>>({});
  const refresh = () => requestAnimationFrame(() => setModel(manage.read()));
  const { tabs, addable } = model;
  if (!tabs.length) return null;

  const picker = (
    trigger: React.ReactElement,
    pick: (field: string) => void,
  ) => (
    <InlinePicker width={260} stop trigger={trigger}>
      {(close) => (
        <SelectMenu
          searchable={addable.length > 7}
          items={addable.map((widget) => ({
            value: widget.field,
            label: widget.name,
            icon: <Icon icon={widget.icon} width={14} aria-hidden="true" />,
          }))}
          value={null}
          onPick={(field) => {
            if (typeof field !== "string") return;
            pick(field);
            close();
            refresh();
          }}
          onClose={close}
        />
      )}
    </InlinePicker>
  );

  return (
    <fieldset className={styles.group}>
      <legend className={styles.label}>{t("tabsManage")}</legend>
      <ol className={styles.tabCards}>
        {tabs.map((tab, index) => {
          const label = names[tab.id] ?? tab.name;
          const shownName = label || tab.placeholder;
          // The last widget of the second-to-last tab would take the bar
          // apart: that is a drag out of the bar, not a cross here.
          const lastOfTwo = tabs.length <= 2 && tab.widgets.length < 2;
          return (
            <li key={tab.id} className={styles.tabCard}>
              <div className={styles.tabCardHead}>
                {icons && (
                  <InlinePicker
                    width={248}
                    stop
                    trigger={
                      <button
                        type="button"
                        className={styles.tabIconPick}
                        aria-label={t("tabIcon", { tab: shownName })}
                        title={t("tabIcon", { tab: shownName })}
                      >
                        <Icon icon={tab.icon ?? tab.defaultIcon} width={16} />
                      </button>
                    }
                  >
                    {(close) => (
                      <div className={styles.tabIconGrid}>
                        {/* Its field's symbol, as it was without a choice. */}
                        <button
                          type="button"
                          className={styles.iconChoice}
                          aria-pressed={!tab.icon}
                          aria-label={t("tabIconDefault")}
                          title={t("tabIconDefault")}
                          onClick={() => {
                            manage.setIcon(tab.id, undefined);
                            close();
                            refresh();
                          }}
                        >
                          <Icon icon={tab.defaultIcon} width={16} />
                        </button>
                        {ISSUE_GROUP_ICONS.map((icon) => (
                          <button
                            key={icon}
                            type="button"
                            className={styles.iconChoice}
                            aria-pressed={tab.icon === icon}
                            aria-label={t("pickIcon", {
                              icon: icon.replace("lucide:", ""),
                            })}
                            onClick={() => {
                              manage.setIcon(tab.id, icon);
                              close();
                              refresh();
                            }}
                          >
                            <Icon icon={icon} width={16} />
                          </button>
                        ))}
                      </div>
                    )}
                  </InlinePicker>
                )}
                <input
                  className={styles.input}
                  value={label}
                  placeholder={tab.placeholder}
                  aria-label={t("renameTab", { tab: tab.placeholder })}
                  maxLength={ISSUE_LAYOUT_TAB_NAME_MAX}
                  onChange={(event) => {
                    const next = event.target.value;
                    setNames((current) => ({ ...current, [tab.id]: next }));
                    manage.rename(tab.id, next);
                  }}
                />
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<Icon icon="lucide:arrow-left" width={14} />}
                  aria-label={t("tabEarlier", { tab: shownName })}
                  title={t("tabEarlier", { tab: shownName })}
                  disabled={index === 0}
                  onClick={() => {
                    manage.moveTab(tab.id, -1);
                    refresh();
                  }}
                />
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<Icon icon="lucide:arrow-right" width={14} />}
                  aria-label={t("tabLater", { tab: shownName })}
                  title={t("tabLater", { tab: shownName })}
                  disabled={index === tabs.length - 1}
                  onClick={() => {
                    manage.moveTab(tab.id, 1);
                    refresh();
                  }}
                />
              </div>
              <ul className={styles.tabChips}>
                {tab.widgets.map((widget) => (
                  <li key={widget.field} className={styles.tabChip}>
                    <Icon icon={widget.icon} width={13} aria-hidden="true" />
                    <button
                      type="button"
                      className={styles.tabChipOpen}
                      title={t("settingsFor", { name: widget.name })}
                      onClick={() => manage.openWidget(widget.field)}
                    >
                      {widget.name}
                    </button>
                    <button
                      type="button"
                      aria-label={t("tabWidgetOut", { name: widget.name })}
                      title={
                        lastOfTwo
                          ? t("tabWidgetLast")
                          : t("tabWidgetOut", { name: widget.name })
                      }
                      disabled={lastOfTwo}
                      onClick={() => {
                        manage.removeWidget(widget.field);
                        refresh();
                      }}
                    >
                      <Icon icon="lucide:x" width={12} aria-hidden="true" />
                    </button>
                  </li>
                ))}
                {addable.length > 0 && (
                  <li>
                    {picker(
                      <button
                        type="button"
                        className={styles.tabChipAdd}
                        aria-label={t("tabWidgetAdd", { tab: shownName })}
                      >
                        <Icon
                          icon="lucide:plus"
                          width={12}
                          aria-hidden="true"
                        />
                        {t("tabWidget")}
                      </button>,
                      (field) => manage.addWidget(tab.id, field),
                    )}
                  </li>
                )}
              </ul>
            </li>
          );
        })}
      </ol>
      {addable.length > 0 &&
        picker(
          <Button
            variant="outline"
            size="sm"
            icon={<Icon icon="lucide:plus" width={14} />}
          >
            {t("tabNew")}
          </Button>,
          (field) => manage.addTab(field),
        )}
    </fieldset>
  );
}
