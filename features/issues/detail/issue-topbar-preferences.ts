"use client";

import { useSyncExternalStore } from "react";

/**
 * The issue topbar, arranged by each person — as simple as a browser's
 * toolbar (Chrome, Firefox): every action is either pinned to the bar or
 * sits in the "More" menu. The bar is one row; the flexible space splits it
 * into a left and a right side. "More" and the close button are fixed and
 * not part of the arrangement.
 */
export const TOPBAR_ACTIONS = [
  "back",
  "project",
  "identifier",
  "title",
  "previous",
  "next",
  "switcher",
  "copyLink",
  "copyId",
  "viewMode",
  "openPage",
  "editLayout",
  "share",
] as const;

export type TopbarAction = (typeof TOPBAR_ACTIONS)[number];
/** The flexible space: what stands before it is on the left. */
export const TOPBAR_SPACER = "spacer";
export type TopbarDivider = `divider:${string}`;
export type TopbarItem = TopbarAction | typeof TOPBAR_SPACER | TopbarDivider;
/** Icons only, or icon and name, on the plain buttons. */
export type TopbarLabels = "icons" | "text";

export interface TopbarLayout {
  /** The bar from left to right; holds the spacer exactly once. */
  bar: readonly TopbarItem[];
  /** Own names; a missing one is the action's standard name. */
  names: Readonly<Partial<Record<TopbarAction, string>>>;
  labels: TopbarLabels;
}

export const DIVIDER_LIMIT = 6;
export const TOPBAR_NAME_MAX = 40;

export function isTopbarAction(item: unknown): item is TopbarAction {
  return TOPBAR_ACTIONS.some((action) => action === item);
}

export function isTopbarDivider(item: unknown): item is TopbarDivider {
  return typeof item === "string" && /^divider:[\w-]{1,48}$/.test(item);
}

export const DEFAULT_TOPBAR_LAYOUT: TopbarLayout = {
  bar: [
    "back",
    "project",
    "identifier",
    TOPBAR_SPACER,
    "previous",
    "next",
    "switcher",
    "viewMode",
    "openPage",
    "editLayout",
    "share",
  ],
  names: {},
  labels: "icons",
};

/** Actions in the "More" menu: everything not pinned to the bar. */
export function unpinnedTopbarActions(layout: TopbarLayout) {
  return TOPBAR_ACTIONS.filter((action) => !layout.bar.includes(action));
}

/** Pins an action at the bar's right end, or puts it into "More". */
export function pinTopbarAction(
  layout: TopbarLayout,
  action: TopbarAction,
  pinned: boolean,
): TopbarLayout {
  const bar = layout.bar.filter((item) => item !== action);
  return { ...layout, bar: pinned ? [...bar, action] : bar };
}

/** Moves an item of the bar to `index` (counted without the item). */
export function moveTopbarItem(
  layout: TopbarLayout,
  item: TopbarItem,
  index: number,
): TopbarLayout {
  const from = layout.bar.indexOf(item);
  if (from < 0) return layout;
  const bar = layout.bar.filter((entry) => entry !== item);
  const to = Math.max(0, Math.min(bar.length, index));
  if (to === from) return layout;
  bar.splice(to, 0, item);
  return { ...layout, bar };
}

export function renameTopbarAction(
  layout: TopbarLayout,
  action: TopbarAction,
  name: string,
): TopbarLayout {
  const { [action]: _, ...names } = layout.names;
  const trimmed = name.slice(0, TOPBAR_NAME_MAX);
  return {
    ...layout,
    names: trimmed.trim() ? { ...names, [action]: trimmed } : names,
  };
}

/** A new divider at the bar's right end — until the limit. */
export function addTopbarDivider(layout: TopbarLayout): TopbarLayout {
  if (layout.bar.filter(isTopbarDivider).length >= DIVIDER_LIMIT) return layout;
  const id: TopbarDivider = `divider:${crypto.randomUUID()}`;
  return { ...layout, bar: [...layout.bar, id] };
}

export function removeTopbarDivider(
  layout: TopbarLayout,
  divider: TopbarDivider,
): TopbarLayout {
  return { ...layout, bar: layout.bar.filter((item) => item !== divider) };
}

export function sameTopbarLayout(a: TopbarLayout, b: TopbarLayout) {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * A stored layout, cleaned: unknown entries go, each action counts once,
 * the spacer is there exactly once. The earlier format (free positions
 * from 0 to 1, groups, spaces) becomes this one: groups give up their
 * members, the spacer goes between the left half and the right half.
 */
export function parseTopbarLayout(value: string | null): TopbarLayout {
  if (value === null) return DEFAULT_TOPBAR_LAYOUT;
  try {
    const stored = JSON.parse(value);
    if (!stored || typeof stored !== "object") return DEFAULT_TOPBAR_LAYOUT;
    const raw = Array.isArray(stored.bar) ? (stored.bar as unknown[]) : null;
    if (!raw) return DEFAULT_TOPBAR_LAYOUT;

    const entries: unknown[] =
      stored.v === 2
        ? raw
        : // Earlier: `{ id, at }` with groups; the spacer falls where the
          // positions cross the middle.
          (() => {
            const placed = raw
              .flatMap((entry) =>
                entry &&
                typeof entry === "object" &&
                "id" in entry &&
                "at" in entry &&
                typeof entry.at === "number"
                  ? [{ id: entry.id, at: entry.at }]
                  : [],
              )
              .sort((a, b) => a.at - b.at);
            const flat = placed.flatMap(({ id, at }) => {
              const members: unknown = stored.groups?.[id as string];
              return (Array.isArray(members) ? members : [id]).map(
                (member) => ({ id: member, at }),
              );
            });
            const split = flat.findIndex(({ at }) => at >= 0.5);
            const ids = flat.map(({ id }) => id);
            ids.splice(split < 0 ? ids.length : split, 0, TOPBAR_SPACER);
            return ids;
          })();

    const seen = new Set<TopbarItem>();
    const bar: TopbarItem[] = [];
    for (const entry of entries) {
      const ok =
        isTopbarAction(entry) ||
        entry === TOPBAR_SPACER ||
        (isTopbarDivider(entry) &&
          bar.filter(isTopbarDivider).length < DIVIDER_LIMIT);
      if (!ok || seen.has(entry as TopbarItem)) continue;
      seen.add(entry as TopbarItem);
      bar.push(entry as TopbarItem);
    }
    if (!bar.includes(TOPBAR_SPACER)) bar.push(TOPBAR_SPACER);

    const names: Partial<Record<TopbarAction, string>> = {};
    if (stored.names && typeof stored.names === "object")
      for (const [action, name] of Object.entries(stored.names))
        if (isTopbarAction(action) && typeof name === "string" && name.trim())
          names[action] = name.slice(0, TOPBAR_NAME_MAX);

    return {
      bar,
      names,
      labels: stored.labels === "text" ? "text" : "icons",
    };
  } catch {
    return DEFAULT_TOPBAR_LAYOUT;
  }
}

const unsaved = new Map<string, string>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function read(key: string) {
  const cached = unsaved.get(key);
  if (cached !== undefined) return cached;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** One topbar per person, for the panel, the dialog and the page alike. */
export function useIssueTopbarPreferences(userId: string) {
  const key = `barynt:issue-topbar:${userId}`;
  const stored = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => null,
  );
  const save = (layout: TopbarLayout) => {
    const value = JSON.stringify({ v: 2, ...layout });
    try {
      window.localStorage.setItem(key, value);
      unsaved.delete(key);
    } catch {
      unsaved.set(key, value);
    }
    for (const listener of listeners) listener();
  };
  return { layout: parseTopbarLayout(stored), save };
}
