"use client";

import { useSyncExternalStore } from "react";

/**
 * The issue topbar, arranged by each person — as simple as a browser's
 * toolbar (Chrome, Firefox): every action is pinned to the bar, sits in
 * the "More" menu, or is hidden — then it shows in neither until it is
 * shown again. Bar and menu each have an order of their own, with dividers
 * in both. The bar is one row; the flexible space splits it into a left and a
 * right side. "More", "Customize topbar" (always the menu's last row) and
 * the close button are fixed and not part of the arrangement.
 */
/** The issue's own commands (`useIssueMenu`), placed like any action. */
export const ISSUE_COMMANDS = [
  "watch",
  "parent",
  "subIssue",
  "clone",
  "move",
  "widgets",
  "export",
  "archive",
  "delete",
] as const;
export type IssueCommand = (typeof ISSUE_COMMANDS)[number];

export function isIssueCommand(item: unknown): item is IssueCommand {
  return ISSUE_COMMANDS.some((command) => command === item);
}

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
  ...ISSUE_COMMANDS,
] as const;

export type TopbarAction = (typeof TOPBAR_ACTIONS)[number];
/** The flexible space: what stands before it is on the left. */
export const TOPBAR_SPACER = "spacer";
export type TopbarDivider = `divider:${string}`;
export type TopbarItem = TopbarAction | typeof TOPBAR_SPACER | TopbarDivider;
/** Where an item sits: in the bar, in the "More" menu, or hidden. */
export type TopbarPlace = "bar" | "menu" | "hidden";
/** Icons only, or icon and name, on the plain buttons. */
export type TopbarLabels = "icons" | "text";

export interface TopbarLayout {
  /** The bar from left to right; holds the spacer exactly once. */
  bar: readonly TopbarItem[];
  /** The "More" menu from top to bottom: every action not in the bar, and
   *  dividers; never the spacer. */
  menu: readonly (TopbarAction | TopbarDivider)[];
  /** Actions shown nowhere — neither in the bar nor in "More". */
  hidden: readonly TopbarAction[];
  /** Own names; a missing one is the action's standard name. */
  names: Readonly<Partial<Record<TopbarAction, string>>>;
  labels: TopbarLabels;
}

/** Dividers per place: the bar's row is short, the menu's column long. */
export const DIVIDER_LIMIT = 6;
export const MENU_DIVIDER_LIMIT = 10;
export const TOPBAR_NAME_MAX = 40;

export function isTopbarAction(item: unknown): item is TopbarAction {
  return TOPBAR_ACTIONS.some((action) => action === item);
}

export function isTopbarDivider(item: unknown): item is TopbarDivider {
  return typeof item === "string" && /^divider:[\w-]{1,48}$/.test(item);
}

export const DEFAULT_TOPBAR_LAYOUT: TopbarLayout = {
  // Where the issue is on the left; stepping through the list, the view
  // and sharing on the right, each its own group.
  bar: [
    "back",
    "project",
    "identifier",
    TOPBAR_SPACER,
    "previous",
    "next",
    "switcher",
    "divider:b1",
    "viewMode",
    "openPage",
    "divider:b2",
    "share",
    "editLayout",
  ],
  menu: [
    "watch",
    "divider:m1",
    "copyLink",
    "copyId",
    "parent",
    "subIssue",
    "clone",
    "move",
    "divider:m2",
    "widgets",
    "export",
    "divider:m3",
    "archive",
    "delete",
  ],
  // The title stands right under the bar: copying it is rarely needed.
  hidden: ["title"],
  names: {},
  labels: "icons",
};

/** Actions in the "More" menu, in its order. */
export function unpinnedTopbarActions(layout: TopbarLayout) {
  return layout.menu.filter(isTopbarAction);
}

/** Where an item sits now; `null` for one in neither. */
export function topbarPlaceOf(
  layout: TopbarLayout,
  item: TopbarItem,
): TopbarPlace | null {
  if (layout.bar.includes(item)) return "bar";
  if ((layout.menu as readonly TopbarItem[]).includes(item)) return "menu";
  return (layout.hidden as readonly TopbarItem[]).includes(item)
    ? "hidden"
    : null;
}

/** Dividers a place takes: none among the hidden. */
const dividerLimit = (place: TopbarPlace) =>
  place === "bar" ? DIVIDER_LIMIT : place === "menu" ? MENU_DIVIDER_LIMIT : 0;

/**
 * Puts an item at `index` of `place` (counted without the item), from
 * wherever it was. The spacer stays in the bar; a divider only moves where
 * the limit leaves room for it (never among the hidden).
 */
export function moveTopbarItem(
  layout: TopbarLayout,
  item: TopbarItem,
  index: number,
  place: TopbarPlace = topbarPlaceOf(layout, item) ?? "bar",
): TopbarLayout {
  const from = topbarPlaceOf(layout, item);
  if (!from) return layout;
  if (item === TOPBAR_SPACER && place !== "bar") return layout;
  if (
    isTopbarDivider(item) &&
    from !== place &&
    layout[place].filter(isTopbarDivider).length >= dividerLimit(place)
  )
    return layout;
  const lists: Record<TopbarPlace, TopbarItem[]> = {
    bar: layout.bar.filter((entry) => entry !== item),
    menu: layout.menu.filter((entry) => entry !== item),
    hidden: layout.hidden.filter((entry) => entry !== item),
  };
  const target = lists[place];
  const to = Math.max(0, Math.min(target.length, index));
  if (from === place && layout[place].indexOf(item as never) === to)
    return layout;
  target.splice(to, 0, item);
  return {
    ...layout,
    bar: lists.bar,
    menu: lists.menu as TopbarLayout["menu"],
    hidden: lists.hidden as TopbarLayout["hidden"],
  };
}

/** Pins an action at the bar's right end, or puts it at the top of
 *  "More" — where it is seen at once. */
export function pinTopbarAction(
  layout: TopbarLayout,
  action: TopbarAction,
  pinned: boolean,
): TopbarLayout {
  const place = pinned ? "bar" : "menu";
  if (topbarPlaceOf(layout, action) === place) return layout;
  return moveTopbarItem(layout, action, pinned ? layout.bar.length : 0, place);
}

/** Hides an action (shown nowhere), or shows it again at the top of
 *  "More", where it is found at once. */
export function hideTopbarAction(
  layout: TopbarLayout,
  action: TopbarAction,
  hidden: boolean,
): TopbarLayout {
  const place = topbarPlaceOf(layout, action);
  if (hidden)
    return place === "hidden"
      ? layout
      : moveTopbarItem(layout, action, layout.hidden.length, "hidden");
  return place === "hidden"
    ? moveTopbarItem(layout, action, 0, "menu")
    : layout;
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

/** Whether `place` has room for one more divider. */
export function canAddTopbarDivider(layout: TopbarLayout, place: TopbarPlace) {
  return layout[place].filter(isTopbarDivider).length < dividerLimit(place);
}

/** A new divider at the end of the bar or the menu — until the limit. */
export function addTopbarDivider(
  layout: TopbarLayout,
  place: TopbarPlace = "bar",
): TopbarLayout {
  if (!canAddTopbarDivider(layout, place)) return layout;
  const id: TopbarDivider = `divider:${crypto.randomUUID()}`;
  return place === "bar"
    ? { ...layout, bar: [...layout.bar, id] }
    : { ...layout, menu: [...layout.menu, id] };
}

export function removeTopbarDivider(
  layout: TopbarLayout,
  divider: TopbarDivider,
): TopbarLayout {
  return {
    ...layout,
    bar: layout.bar.filter((item) => item !== divider),
    menu: layout.menu.filter((item) => item !== divider),
  };
}

/**
 * What a list of items shows of its dividers: one only between two shown
 * entries — none first, none last, never two in a row (a group whose
 * entries are all hidden leaves one divider).
 */
export function visibleTopbarItems<T extends TopbarItem>(
  items: readonly T[],
  shown: (item: T) => boolean,
): T[] {
  const out: T[] = [];
  let entryBefore = false;
  let pending: T | null = null;
  for (const item of items) {
    if (isTopbarDivider(item)) {
      if (entryBefore) pending ??= item;
      continue;
    }
    // The spacer always stands; it neither opens nor closes a group.
    if (item === TOPBAR_SPACER) {
      out.push(item);
      continue;
    }
    if (!shown(item)) continue;
    if (pending) out.push(pending);
    pending = null;
    entryBefore = true;
    out.push(item);
  }
  return out;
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
      stored.v >= 2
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

    // Hidden since v4; before, nothing was.
    const hidden: TopbarAction[] = [];
    if (stored.v >= 4 && Array.isArray(stored.hidden))
      for (const entry of stored.hidden as unknown[]) {
        if (!isTopbarAction(entry) || seen.has(entry)) continue;
        seen.add(entry);
        hidden.push(entry);
      }

    // The menu's own order since v3; before, the standard one. An action
    // in neither place (one added since) joins the menu where the
    // standard puts it.
    const storedMenu: unknown[] =
      stored.v >= 3 && Array.isArray(stored.menu)
        ? stored.menu
        : DEFAULT_TOPBAR_LAYOUT.menu;
    const menu: (TopbarAction | TopbarDivider)[] = [];
    for (const entry of storedMenu) {
      const ok =
        isTopbarAction(entry) ||
        (isTopbarDivider(entry) &&
          menu.filter(isTopbarDivider).length < MENU_DIVIDER_LIMIT);
      if (!ok || seen.has(entry)) continue;
      seen.add(entry);
      menu.push(entry);
    }
    for (const [index, entry] of DEFAULT_TOPBAR_LAYOUT.menu.entries()) {
      if (!isTopbarAction(entry) || seen.has(entry)) continue;
      // After the standard entry before it, if that is in the menu;
      // first otherwise.
      const before = DEFAULT_TOPBAR_LAYOUT.menu
        .slice(0, index)
        .findLast((other) => menu.includes(other));
      menu.splice(before ? menu.indexOf(before) + 1 : 0, 0, entry);
      seen.add(entry);
    }
    // The rest (the bar's own actions, taken out of it) at the top, where
    // "More" always listed them.
    menu.unshift(...TOPBAR_ACTIONS.filter((action) => !seen.has(action)));

    const names: Partial<Record<TopbarAction, string>> = {};
    if (stored.names && typeof stored.names === "object")
      for (const [action, name] of Object.entries(stored.names))
        if (isTopbarAction(action) && typeof name === "string" && name.trim())
          names[action] = name.slice(0, TOPBAR_NAME_MAX);

    return {
      bar,
      menu,
      hidden,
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
    const value = JSON.stringify({ v: 4, ...layout });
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
