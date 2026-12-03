"use client";

import { Icon } from "@iconify/react";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { InlinePicker } from "@/components/ui/atoms/InlinePicker/InlinePicker";
import type { ISelectItem } from "@/components/ui/atoms/SelectMenu/SelectMenu";
import { SelectMenu } from "@/components/ui/atoms/SelectMenu/SelectMenu";
import { SplitButton } from "@/components/ui/atoms/SplitButton/SplitButton";
import { setFabAction } from "@/lib/fab-action";
import { useShortcut } from "@/lib/shortcuts/useShortcut";
import { PHONE_QUERY, useMediaQuery } from "@/lib/utils/useMediaQuery";
import styles from "./editBar.module.scss";

export interface EditBarProps {
  /** Opens the way to new widgets: a button on a wide screen, the floating
   *  plus on a tablet and phone. */
  add: { label: string; shortLabel: string; run: () => void };
  /** The mode switch (wide / compact) — next to "add", a row of its own on a
   *  phone. */
  mode?: React.ReactNode;
  history: {
    canUndo: boolean;
    canRedo: boolean;
    undo: () => void;
    redo: () => void;
    undoLabel: string;
    redoLabel: string;
  };
  dirty: boolean;
  unsavedLabel: string;
  pending?: boolean;
  cancelLabel: string;
  onCancel: () => void;
  /** One main way to save, the others (and extras) behind the arrow. */
  save: {
    label: string;
    /** The same, shorter, for a phone. */
    phoneLabel?: string;
    onClick: () => void;
    items: ISelectItem[];
    onPick: (value: string | number | null) => void;
    menuLabel: string;
  };
  /** A ⋯ menu for what isn't saving: preview and example switches, reset to
   *  the default. Left out without items. */
  more?: {
    label: string;
    items: ISelectItem[];
    onPick: (value: string | number | null) => void;
  };
  /** Turns the ⌘Z / ⇧⌘Z shortcuts off, e.g. while a window is open. */
  shortcuts?: boolean;
}

/**
 * The bar of edit mode, the same for the dashboard and the issue: what
 * arranges on the left (add, wide/compact), undo and redo in the middle,
 * what ends the session on the right (unsaved, cancel, save ▾). On a phone
 * it is two narrow rows — cancel · undo/redo · save, then the mode switch —
 * and "add" is the floating plus.
 */
export function EditBar({
  add,
  mode,
  history,
  dirty,
  unsavedLabel,
  pending = false,
  cancelLabel,
  onCancel,
  save,
  more,
  shortcuts = true,
}: EditBarProps) {
  const isPhone = useMediaQuery(PHONE_QUERY);
  const addRef = useRef(add.run);
  addRef.current = add.run;
  useEffect(() => {
    setFabAction({
      label: add.label,
      text: add.shortLabel,
      icon: "lucide:plus",
      variant: "elevated",
      run: () => addRef.current(),
    });
    return () => setFabAction(null);
  }, [add.label, add.shortLabel]);

  useShortcut("mod+z", history.undo, { enabled: shortcuts && history.canUndo });
  useShortcut("mod+shift+z", history.redo, {
    enabled: shortcuts && history.canRedo,
  });

  // A phone has no room for the ⋯ button: its items join the save menu.
  const moreItems = more?.items ?? [];
  const mergeMore = isPhone && moreItems.length > 0;
  const saveItems = mergeMore ? [...save.items, ...moreItems] : save.items;
  const pickSave = (value: string | number | null) => {
    if (mergeMore && moreItems.some((item) => item.value === value))
      more?.onPick(value);
    else save.onPick(value);
  };

  return (
    <div
      className={styles.bar}
      data-dirty={dirty || undefined}
      data-mode={mode ? true : undefined}
    >
      <div className={styles.start}>
        <Button
          variant="primary"
          size="md"
          className={styles.add}
          icon={<Icon icon="lucide:plus" width={15} />}
          onClick={add.run}
        >
          {add.label}
        </Button>
        {mode && <div className={styles.mode}>{mode}</div>}
      </div>

      <div className={styles.history}>
        <button
          type="button"
          aria-label={history.undoLabel}
          title={history.undoLabel}
          disabled={!history.canUndo || pending}
          onClick={history.undo}
        >
          <Icon icon="lucide:undo-2" width={17} />
        </button>
        <button
          type="button"
          aria-label={history.redoLabel}
          title={history.redoLabel}
          disabled={!history.canRedo || pending}
          onClick={history.redo}
        >
          <Icon icon="lucide:redo-2" width={17} />
        </button>
      </div>

      <div className={styles.end}>
        {dirty && (
          <span className={styles.unsaved} role="status">
            {unsavedLabel}
          </span>
        )}
        <Button
          variant="ghost"
          size="md"
          className={styles.cancel}
          onClick={onCancel}
          disabled={pending}
        >
          {cancelLabel}
        </Button>
        <Button
          variant="ghost"
          size="md"
          className={styles.cancelIcon}
          icon={<Icon icon="lucide:x" width={18} />}
          aria-label={cancelLabel}
          title={cancelLabel}
          onClick={onCancel}
          disabled={pending}
        />
        <span className={styles.save}>
          <SplitButton
            label={isPhone ? (save.phoneLabel ?? save.label) : save.label}
            onClick={save.onClick}
            items={saveItems}
            onPick={pickSave}
            menuLabel={save.menuLabel}
            disabled={pending}
          />
        </span>
        {more && !mergeMore && moreItems.length > 0 && (
          <span className={styles.more}>
            <InlinePicker
              width={260}
              align="end"
              title={more.label}
              trigger={
                <Button
                  variant="elevated"
                  size="md"
                  icon={<Icon icon="lucide:ellipsis" width={18} />}
                  aria-label={more.label}
                  title={more.label}
                  disabled={pending}
                />
              }
            >
              {(close) => (
                <SelectMenu
                  items={more.items}
                  value={null}
                  onPick={(value) => {
                    close();
                    more.onPick(value);
                  }}
                  onClose={close}
                />
              )}
            </InlinePicker>
          </span>
        )}
      </div>
    </div>
  );
}
