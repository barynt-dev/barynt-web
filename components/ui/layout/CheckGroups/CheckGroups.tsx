"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import styles from "./checkGroups.module.scss";

export interface CheckGroupItem {
  id: string;
  label: string;
  /** A line under the label: what it allows or sends. */
  hint?: string;
  /** The technical name, small at the end (`issues:read`). */
  code?: string;
}

export interface CheckGroup {
  id: string;
  label: string;
  /** Quiet text after the group's name. */
  hint?: string;
  items: CheckGroupItem[];
}

/** A ready-made choice above the list ("Read only", "Everything"). It shows
 *  as on while the choice is exactly its items. */
export interface CheckPreset {
  id: string;
  label: string;
  ids: string[];
}

interface Props {
  /** The list's name for screen readers. */
  label: string;
  groups: CheckGroup[];
  value: ReadonlySet<string>;
  onChange: (next: Set<string>) => void;
  disabled?: boolean;
  presets?: CheckPreset[];
  /** A search field above the list, with this placeholder. */
  searchPlaceholder?: string;
  /** Which groups start open: all, or the ones with something picked. */
  initiallyOpen?: "all" | "picked";
}

/**
 * Checkboxes in groups — the card list of the issue widgets (each row a
 * soft card of its own) with the items indented under their group. The
 * group's row has a checkbox of its own for all of its items (a dash while
 * only some are on) and opens or closes with its name or the chevron.
 * Optionally with a search over labels, hints and codes, and presets.
 * Used for a webhook's events and an API key's scopes alike.
 */
export function CheckGroups({
  label,
  groups,
  value,
  onChange,
  disabled,
  presets,
  searchPlaceholder,
  initiallyOpen = "picked",
}: Props) {
  const t = useTranslations("checkGroups");
  const baseId = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Set<string>>(
    () =>
      new Set(
        groups
          .filter(
            (group) =>
              initiallyOpen === "all" ||
              group.items.some((item) => value.has(item.id)),
          )
          .map((group) => group.id),
      ),
  );

  const needle = query.trim().toLowerCase();
  const matches = (text: string | undefined) =>
    !!text && text.toLowerCase().includes(needle);
  const shown = needle
    ? groups
        .map((group) =>
          matches(group.label)
            ? group
            : {
                ...group,
                items: group.items.filter(
                  (item) =>
                    matches(item.label) ||
                    matches(item.hint) ||
                    matches(item.code),
                ),
              },
        )
        .filter((group) => group.items.length > 0)
    : groups;

  const setOn = (ids: string[], on: boolean) => {
    const next = new Set(value);
    for (const id of ids) {
      if (on) next.add(id);
      else next.delete(id);
    }
    onChange(next);
  };

  const toggleOpen = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const applyPreset = (preset: CheckPreset) => {
    const next = new Set(preset.ids);
    onChange(next);
    setOpen((prev) => {
      const opened = new Set(prev);
      for (const group of groups)
        if (group.items.some((item) => next.has(item.id))) opened.add(group.id);
      return opened;
    });
  };

  const isPreset = (preset: CheckPreset) =>
    preset.ids.length === value.size && preset.ids.every((id) => value.has(id));

  return (
    <div className={styles.wrap}>
      {(searchPlaceholder || presets?.length) && (
        <div className={styles.tools}>
          {searchPlaceholder && (
            <label className={styles.search}>
              <Icon icon="lucide:search" width={14} aria-hidden />
              <input
                type="search"
                value={query}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                disabled={disabled}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
          )}
          {presets?.map((preset) => (
            <Button
              variant="outline"
              size="md"
              key={preset.id}
              type="button"
              className={styles.preset}
              aria-pressed={isPreset(preset)}
              disabled={disabled}
              onClick={() => applyPreset(preset)}
            >
              {preset.label}
            </Button>
          ))}
        </div>
      )}

      {/* biome-ignore lint/a11y/useSemanticElements: a fieldset can't hold the group rows' layout */}
      <div className={styles.groups} role="group" aria-label={label}>
        {shown.map((group) => {
          const ids = group.items.map((item) => item.id);
          const picked = ids.filter((id) => value.has(id)).length;
          const total = ids.length;
          const isOpen = !!needle || open.has(group.id);
          const listId = `${baseId}-${group.id}`;
          return (
            <div key={group.id} className={styles.group}>
              <div className={styles.head} data-open={isOpen || undefined}>
                <input
                  type="checkbox"
                  checked={picked > 0 && picked === total}
                  ref={(el) => {
                    if (el) el.indeterminate = picked > 0 && picked < total;
                  }}
                  disabled={disabled}
                  aria-label={t("selectGroup", { group: group.label })}
                  onChange={(e) => setOn(ids, e.target.checked)}
                />
                <button
                  type="button"
                  className={styles.toggle}
                  aria-expanded={isOpen}
                  aria-controls={listId}
                  disabled={!!needle}
                  onClick={() => toggleOpen(group.id)}
                >
                  <span className={styles.groupName}>
                    {group.label}
                    {group.hint && (
                      <span className={styles.groupHint}>{group.hint}</span>
                    )}
                  </span>
                  <span className={styles.count} aria-hidden>
                    {picked}/{total}
                  </span>
                  <span className={styles.srOnly}>
                    {t("count", { picked, total })}
                  </span>
                  <Icon
                    icon="lucide:chevron-down"
                    width={15}
                    className={styles.chevron}
                    aria-hidden
                  />
                </button>
              </div>
              {isOpen && (
                <ul id={listId} className={styles.items}>
                  {group.items.map((item) => (
                    <li key={item.id}>
                      <label
                        className={styles.item}
                        data-checked={value.has(item.id) || undefined}
                      >
                        <input
                          type="checkbox"
                          checked={value.has(item.id)}
                          disabled={disabled}
                          onChange={(e) => setOn([item.id], e.target.checked)}
                        />
                        <span className={styles.itemText}>
                          <span className={styles.itemLabel}>{item.label}</span>
                          {item.hint && (
                            <span className={styles.itemHint}>{item.hint}</span>
                          )}
                        </span>
                        {item.code && <code>{item.code}</code>}
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
        {needle && shown.length === 0 && (
          <p className={styles.empty}>
            {t("noMatches", { query: query.trim() })}
          </p>
        )}
      </div>
    </div>
  );
}
