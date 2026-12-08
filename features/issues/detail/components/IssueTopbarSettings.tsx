"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { type RefObject, useEffect, useRef } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import type { DragPointer } from "@/lib/utils/pointerDrag";
import {
  DECORATION_LIMIT,
  DEFAULT_TOPBAR_LAYOUT,
  isTopbarDecoration,
  isTopbarGroup,
  type TopbarAction,
  type TopbarGroup,
  type TopbarItem,
  type TopbarLayout,
  type TopbarZone,
} from "../issue-topbar-preferences";
import styles from "./issueTopbarSettings.module.scss";

interface Props {
  editorRef: RefObject<HTMLDivElement | null>;
  layout: TopbarLayout;
  parked: readonly TopbarAction[];
  actions: Record<TopbarAction, { label: string; icon: string }>;
  onMove: (
    item: TopbarItem,
    zone: TopbarZone,
    before?: TopbarItem,
    at?: number,
  ) => void;
  onUngroup: (group: TopbarGroup) => void;
  onReset: (layout: TopbarLayout) => void;
  onUndo?: () => void;
  onDone: () => void;
  onDrag: (pointer: DragPointer, item: TopbarItem, source: HTMLElement) => void;
}

export function IssueTopbarSettings({
  editorRef,
  layout,
  parked,
  actions,
  onMove,
  onReset,
  onUngroup,
  onUndo,
  onDone,
  onDrag,
}: Props) {
  const t = useTranslations();
  const heading = useRef<HTMLHeadingElement>(null);
  const groups = layout.bar.flatMap(({ id }) =>
    isTopbarGroup(id) ? [id] : [],
  );
  const decorationCount = layout.bar.filter(({ id }) =>
    isTopbarDecoration(id),
  ).length;

  useEffect(() => heading.current?.focus({ preventScroll: true }), []);

  const append = (id: TopbarItem) => {
    const more = layout.bar.find((entry) => entry.id === "more");
    const before = more?.at === 1 ? "more" : undefined;
    onMove(id, "bar", before, 1);
    heading.current?.focus({ preventScroll: true });
  };

  const startDrag = (
    event: React.PointerEvent,
    id: TopbarItem,
    source: HTMLElement | null,
  ) => {
    if (source && event.isPrimary && event.button === 0)
      onDrag(event, id, source);
  };

  const actionRow = (id: TopbarAction) => (
    <li
      key={id}
      data-topbar-item={layout.overflow.includes(id) ? id : undefined}
    >
      <div className={styles.row}>
        <span
          className={styles.handle}
          aria-hidden="true"
          onPointerDown={(event) =>
            startDrag(event, id, event.currentTarget.parentElement)
          }
        >
          <Icon icon="lucide:grip-vertical" width={15} />
        </span>
        <button
          type="button"
          className={styles.item}
          aria-label={t("issueTopbar.pinItem", { item: actions[id].label })}
          title={actions[id].label}
          onClick={() => append(id)}
          onPointerDown={(event) => {
            if (event.pointerType === "mouse")
              startDrag(event, id, event.currentTarget.parentElement);
          }}
        >
          <Icon icon={actions[id].icon} width={16} aria-hidden="true" />
          <span>{actions[id].label}</span>
          <Icon
            className={styles.addIcon}
            icon="lucide:plus"
            width={15}
            aria-hidden="true"
          />
        </button>
      </div>
    </li>
  );

  return (
    <div
      ref={editorRef}
      role="dialog"
      aria-label={t("issueTopbar.title")}
      className={styles.palette}
    >
      <header className={styles.header}>
        <div className={styles.headerRow}>
          <h2 tabIndex={-1} ref={heading}>
            {t("issueTopbar.title")}
          </h2>
          <Button type="button" variant="primary" size="sm" onClick={onDone}>
            {t("issueTopbar.done")}
          </Button>
        </div>
        <p>{t("issueTopbar.hint")}</p>
      </header>
      <div className={styles.sections} data-topbar-palette-scroll>
        <section>
          <h3>{t("issueTopbar.inMore")}</h3>
          <ul className={styles.list} data-topbar-zone="overflow">
            {parked.map(actionRow)}
            <li className={styles.dropSlot}>{t("issueTopbar.dropInMore")}</li>
          </ul>
        </section>
        {groups.length > 0 && (
          <details className={styles.groups}>
            <summary>{t("issueTopbar.groups")}</summary>
            {groups.map((id) => {
              const members = layout.groups[id] ?? [];
              const label = t("issueTopbar.group", {
                actions: members
                  .map((member) => actions[member].label)
                  .join(", "),
              });
              return (
                <div key={id} className={styles.group}>
                  <Button
                    type="button"
                    variant="text"
                    size="sm"
                    icon={
                      <Icon
                        icon="lucide:unlink"
                        width={14}
                        aria-hidden="true"
                      />
                    }
                    aria-label={t("issueTopbar.ungroup", { group: label })}
                    onClick={() => {
                      onUngroup(id);
                      heading.current?.focus({ preventScroll: true });
                    }}
                  >
                    {t("issueTopbar.ungroupAction")}
                  </Button>
                  <ul>{members.map(actionRow)}</ul>
                </div>
              );
            })}
          </details>
        )}
      </div>
      <div className={styles.decorations}>
        {(["divider", "space"] as const).map((kind) => {
          const newItem = (): TopbarItem => `${kind}:${crypto.randomUUID()}`;
          return (
            <Button
              key={kind}
              type="button"
              variant="elevated"
              className={styles.decorationCard}
              textAlign="left"
              size="sm"
              data-topbar-template
              disabled={decorationCount >= DECORATION_LIMIT}
              icon={
                <Icon
                  icon={kind === "space" ? "lucide:space" : "lucide:minus"}
                  rotate={kind === "divider" ? 1 : undefined}
                  width={18}
                  aria-hidden="true"
                />
              }
              onPointerDown={(event) =>
                startDrag(event, newItem(), event.currentTarget)
              }
              onClick={() => append(newItem())}
            >
              {t(
                kind === "space" ? "issueTopbar.space" : "issueTopbar.divider",
              )}
            </Button>
          );
        })}
      </div>
      <footer className={styles.footer}>
        <Button
          type="button"
          variant="outline"
          size="sm"
          full
          disabled={
            JSON.stringify(layout) === JSON.stringify(DEFAULT_TOPBAR_LAYOUT)
          }
          icon={<Icon icon="lucide:rotate-ccw" width={14} aria-hidden="true" />}
          onClick={() => onReset(DEFAULT_TOPBAR_LAYOUT)}
        >
          {t("display.reset")}
        </Button>
        {onUndo && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            title={t("issueTopbar.undo")}
            aria-label={t("issueTopbar.undo")}
            icon={<Icon icon="lucide:undo-2" width={15} aria-hidden="true" />}
            onClick={onUndo}
          />
        )}
      </footer>
    </div>
  );
}
