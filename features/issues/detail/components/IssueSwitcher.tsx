"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { type RefObject, useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { Input } from "@/components/ui/atoms/Input/Input";
import { Popover } from "@/components/ui/atoms/Popover/Popover";
import type { IssueNavigationScope } from "@/features/issues/navigation/issue-switcher";
import styles from "./issueSwitcher.module.scss";

interface IssueSwitcherProps extends IssueNavigationScope {
  current: string;
  disabled?: boolean;
  /** When opened from the overflow menu, anchor to its button. */
  overflow?: { anchor: RefObject<HTMLButtonElement | null>; close: () => void };
}

export function IssueSwitcher({
  current,
  options,
  select,
  disabled,
  overflow,
}: IssueSwitcherProps) {
  const t = useTranslations("issueSwitcher");
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const anchor = overflow?.anchor ?? trigger;
  const id = useId();
  const close = () => {
    setOpen(false);
    overflow?.close();
    anchor.current?.focus({ preventScroll: true });
  };

  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  return (
    <>
      {!overflow && (
        <Button
          ref={trigger}
          type="button"
          variant="ghost"
          size="sm"
          icon={<Icon icon="lucide:list-filter" aria-hidden="true" />}
          aria-label={t("open")}
          title={t("open")}
          aria-expanded={open && !disabled}
          aria-haspopup="dialog"
          aria-controls={open && !disabled ? id : undefined}
          disabled={disabled}
          onClick={() => setOpen(!open)}
        />
      )}
      <Popover
        anchorRef={anchor}
        portalRoot={anchor.current?.closest<HTMLElement>(
          '[role="dialog"][aria-modal="true"]',
        )}
        open={(open || !!overflow) && !disabled}
        onClose={close}
        align="end"
        width={380}
      >
        <IssueSwitcherResults
          id={id}
          current={current}
          options={options}
          close={close}
          select={select}
        />
      </Popover>
    </>
  );
}

function IssueSwitcherResults({
  id,
  current,
  options,
  close,
  select,
}: IssueSwitcherProps & {
  id: string;
  close: () => void;
}) {
  const t = useTranslations("issueSwitcher");
  const inputRef = useRef<HTMLInputElement>(null);
  const activeRef = useRef<HTMLButtonElement>(null);
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState<string>();
  const listId = `${id}-issues`;
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const matches = options.filter(({ identifier, title }) => {
    const text = `${identifier} ${title}`.toLowerCase();
    return terms.every((term) => text.includes(term));
  });
  const highlighted = matches.findIndex(
    ({ identifier }) =>
      identifier === (highlight ?? (!terms.length ? current : undefined)),
  );
  const activeIndex = Math.max(0, highlighted);
  const active = matches[activeIndex];

  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
  }, []);

  const activeId = active ? `${listId}-${activeIndex}` : undefined;
  useEffect(() => {
    if (activeRef.current?.id === activeId) {
      activeRef.current?.scrollIntoView({ block: "nearest" });
    }
  }, [activeId]);

  const pick = (identifier: string) => {
    close();
    if (identifier !== current) select(identifier);
  };

  return (
    <div
      id={id}
      role="dialog"
      aria-label={t("open")}
      className={styles.switcher}
    >
      <Input
        ref={inputRef}
        variant="search"
        placeholder={t("search")}
        aria-label={t("search")}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded="true"
        aria-controls={listId}
        aria-activedescendant={activeId}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setHighlight(undefined);
        }}
        onKeyDown={(event) => {
          if (event.key === "Tab") {
            close();
            return;
          }
          if (
            event.key === "Enter" &&
            active &&
            !event.nativeEvent.isComposing
          ) {
            event.preventDefault();
            event.stopPropagation();
            pick(active.identifier);
          } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            event.stopPropagation();
            const next = Math.max(
              0,
              Math.min(
                matches.length - 1,
                activeIndex + (event.key === "ArrowDown" ? 1 : -1),
              ),
            );
            setHighlight(matches[next]?.identifier);
          }
        }}
      />
      <div
        id={listId}
        role="listbox"
        aria-label={t("open")}
        className={styles.results}
      >
        {matches.map(({ identifier, title }, index) => (
          <button
            ref={active?.identifier === identifier ? activeRef : undefined}
            id={`${listId}-${index}`}
            key={identifier}
            type="button"
            role="option"
            tabIndex={-1}
            aria-selected={active?.identifier === identifier}
            aria-current={identifier === current ? "true" : undefined}
            className={styles.option}
            onClick={() => pick(identifier)}
          >
            <span className={styles.identifier}>{identifier}</span>
            <span className={styles.title} title={title}>
              {title}
            </span>
            {identifier === current && (
              <Icon icon="lucide:check" width={15} aria-hidden="true" />
            )}
          </button>
        ))}
      </div>
      {matches.length === 0 && (
        <p role="status" className={styles.empty}>
          {t("empty")}
        </p>
      )}
    </div>
  );
}
