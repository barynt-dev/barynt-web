"use client";

import { Icon } from "@iconify/react";
import { useState } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { InlinePicker } from "@/components/ui/atoms/InlinePicker/InlinePicker";
import { SelectMenu } from "@/components/ui/atoms/SelectMenu/SelectMenu";
import styles from "./issueMemberList.module.scss";

export interface MemberItem {
  field: string;
  name: string;
  icon: string;
}

interface Labels {
  add: string;
  none?: string;
  open: (name: string) => string;
  up: (name: string) => string;
  down: (name: string) => string;
  remove: (name: string) => string;
  /** Why the last one can't leave. */
  lastHint?: string;
}

interface Props {
  items: MemberItem[];
  addable: MemberItem[];
  labels: Labels;
  onAdd: (field: string) => void;
  onRemove: (field: string) => void;
  /** Absent: the order is fixed (the arrows and the grip are left out). */
  onMove?: (field: string, by: -1 | 1) => void;
  onOpen: (field: string) => void;
  /** Keeps the last one in. */
  keepOne?: boolean;
}

/**
 * The widgets in a group or a tab, as on the dashboard's elements: a row each
 * (drag or arrows to reorder, a click opens its settings, ✕ takes it out) and
 * a dashed button under them that offers the rest.
 */
export function IssueMemberList({
  items,
  addable,
  labels,
  onAdd,
  onRemove,
  onMove,
  onOpen,
  keepOne,
}: Props) {
  const [dragging, setDragging] = useState<string | null>(null);
  const lock = keepOne && items.length < 2;

  return (
    <div className={styles.list}>
      {items.length === 0 && labels.none && (
        <span className={styles.none}>{labels.none}</span>
      )}
      {items.map((item, index) => (
        // biome-ignore lint/a11y/noStaticElementInteractions: dragging is the pointer shortcut; the arrows do the same for keyboard and touch
        <div
          key={item.field}
          className={styles.row}
          draggable={!!onMove && items.length > 1}
          data-dragging={dragging === item.field || undefined}
          onDragStart={(event) => {
            event.dataTransfer.effectAllowed = "move";
            setDragging(item.field);
          }}
          onDragEnd={() => setDragging(null)}
          onDragOver={(event) => {
            if (!onMove || !dragging || dragging === item.field) return;
            event.preventDefault();
            const from = items.findIndex((m) => m.field === dragging);
            if (from < 0) return;
            onMove(dragging, from < index ? 1 : -1);
          }}
        >
          {onMove && (
            <Icon
              icon="lucide:grip-vertical"
              width={14}
              className={styles.grip}
              aria-hidden="true"
            />
          )}
          <button
            type="button"
            className={styles.open}
            title={labels.open(item.name)}
            onClick={() => onOpen(item.field)}
          >
            <span className={styles.icon}>
              <Icon icon={item.icon} width={14} aria-hidden="true" />
            </span>
            <span className={styles.text}>{item.name}</span>
          </button>
          {onMove && (
            <span className={styles.arrows}>
              <Button
                variant="ghost"
                size="sm"
                type="button"
                aria-label={labels.up(item.name)}
                title={labels.up(item.name)}
                disabled={index === 0}
                onClick={() => onMove(item.field, -1)}
                icon={<Icon icon="lucide:chevron-up" width={14} />}
              />
              <Button
                variant="ghost"
                size="sm"
                type="button"
                aria-label={labels.down(item.name)}
                title={labels.down(item.name)}
                disabled={index === items.length - 1}
                onClick={() => onMove(item.field, 1)}
                icon={<Icon icon="lucide:chevron-down" width={14} />}
              />
            </span>
          )}
          <Button
            variant="ghost"
            size="sm"
            type="button"
            aria-label={labels.remove(item.name)}
            title={
              lock && labels.lastHint
                ? labels.lastHint
                : labels.remove(item.name)
            }
            disabled={lock}
            onClick={() => onRemove(item.field)}
            icon={<Icon icon="lucide:x" width={14} />}
          />
        </div>
      ))}
      {addable.length > 0 && (
        <InlinePicker
          width={280}
          stop
          trigger={
            <Button
              variant="outline"
              size="md"
              full
              type="button"
              icon={<Icon icon="lucide:plus" width={14} />}
            >
              {labels.add}
            </Button>
          }
        >
          {(close) => (
            <SelectMenu
              searchable={addable.length > 6}
              items={addable.map((option) => ({
                value: option.field,
                label: option.name,
                icon: <Icon icon={option.icon} width={14} aria-hidden="true" />,
              }))}
              value={null}
              onPick={(field) => {
                if (typeof field !== "string") return;
                onAdd(field);
                close();
              }}
              onClose={close}
            />
          )}
        </InlinePicker>
      )}
    </div>
  );
}
