"use client";

import { useSyncExternalStore } from "react";

export const TOPBAR_ACTIONS = [
  "back",
  "project",
  "identifier",
  "title",
  "previous",
  "next",
  "switcher",
  "more",
  "copyLink",
  "copyId",
  "viewMode",
  "openPage",
  "editLayout",
  "share",
] as const;

export type TopbarAction = (typeof TOPBAR_ACTIONS)[number];

export type TopbarDecoration = `${"divider" | "space"}:${string}`;
export type TopbarGroup = `group:${string}`;
export type TopbarItem = TopbarAction | TopbarDecoration | TopbarGroup;
export type TopbarZone = "bar" | "overflow";

export interface TopbarPlacement {
  id: TopbarItem;
  /** Position within the available space, from the left (0) to the right (1). */
  at: number;
}

export interface TopbarLayout {
  bar: readonly TopbarPlacement[];
  groups: Readonly<Partial<Record<TopbarGroup, readonly TopbarAction[]>>>;
  overflow: readonly TopbarAction[];
  preferred?: TopbarItem;
}

export function isTopbarDecoration(item: string): item is TopbarDecoration {
  return item.startsWith("divider:") || item.startsWith("space:");
}

export function isTopbarGroup(item: string): item is TopbarGroup {
  return item.startsWith("group:");
}

export function isTopbarAction(item: unknown): item is TopbarAction {
  return TOPBAR_ACTIONS.some((action) => action === item);
}

export const DECORATION_LIMIT = 6;

const DEFAULT_LEFT: readonly TopbarAction[] = ["back", "project", "identifier"];
const DEFAULT_RIGHT: readonly TopbarAction[] = [
  "previous",
  "next",
  "switcher",
  "viewMode",
  "openPage",
  "editLayout",
  "share",
  "more",
];

export const DEFAULT_TOPBAR_LAYOUT: TopbarLayout = {
  bar: [
    ...DEFAULT_LEFT.map((id) => ({ id, at: 0 })),
    ...DEFAULT_RIGHT.map((id) => ({ id, at: 1 })),
  ],
  groups: {},
  overflow: ["title", "copyLink", "copyId"],
};

function insertBefore<T>(list: readonly T[], item: T, before: T | undefined) {
  const index = before === undefined ? -1 : list.indexOf(before);
  return index < 0
    ? [...list, item]
    : [...list.slice(0, index), item, ...list.slice(index)];
}

function replaceItem(
  layout: TopbarLayout,
  item: TopbarItem,
  replacement: readonly TopbarItem[],
): TopbarLayout {
  return {
    ...layout,
    preferred: layout.preferred === item ? replacement[0] : layout.preferred,
    bar: layout.bar.flatMap((entry) =>
      entry.id === item ? replacement.map((id) => ({ ...entry, id })) : [entry],
    ),
  };
}

function detachAction(
  layout: TopbarLayout,
  action: TopbarAction,
): TopbarLayout {
  const next = replaceItem(layout, action, []);
  const groups = { ...layout.groups };
  let result: TopbarLayout = {
    ...next,
    overflow: layout.overflow.filter((id) => id !== action),
    groups,
  };
  for (const [id, members] of Object.entries(groups)) {
    if (!isTopbarGroup(id) || !members?.includes(action)) continue;
    const remaining = members.filter((id) => id !== action);
    if (remaining.length > 1) groups[id] = remaining;
    else {
      delete groups[id];
      result = replaceItem(result, id, remaining);
    }
    break;
  }
  return result;
}

export function moveTopbarItem(
  layout: TopbarLayout,
  item: TopbarItem,
  zone: TopbarZone,
  before?: TopbarItem,
  at = 1,
): TopbarLayout {
  if (item === before || (item === "more" && zone === "overflow"))
    return layout;

  const members = isTopbarGroup(item) ? layout.groups[item] : undefined;
  const next = isTopbarAction(item)
    ? detachAction(layout, item)
    : replaceItem(layout, item, []);

  if (zone === "bar") {
    const target =
      before &&
      isTopbarGroup(before) &&
      !next.groups[before] &&
      isTopbarAction(item)
        ? layout.groups[before]?.find((id) => id !== item)
        : before;
    const position = Math.min(1, Math.max(0, at));
    const index = next.bar.findIndex(
      (entry) =>
        entry.at > position || (entry.at === position && entry.id === target),
    );
    const bar = [...next.bar];
    bar.splice(index < 0 ? bar.length : index, 0, { id: item, at: position });
    return {
      ...next,
      bar,
      preferred:
        item === "more" || isTopbarDecoration(item) ? next.preferred : item,
    };
  }

  if (members && isTopbarGroup(item)) {
    const groups = { ...next.groups };
    delete groups[item];
    return { ...next, groups, overflow: [...next.overflow, ...members] };
  }
  return isTopbarAction(item)
    ? {
        ...next,
        overflow: insertBefore(
          next.overflow,
          item,
          isTopbarAction(before) ? before : undefined,
        ),
      }
    : next;
}

export function groupTopbarAction(
  layout: TopbarLayout,
  item: TopbarAction,
  target: TopbarAction | TopbarGroup,
): TopbarLayout {
  if (item === target || item === "more" || target === "more") return layout;
  if (isTopbarGroup(target)) {
    const members = layout.groups[target];
    if (!members || members.includes(item)) return layout;
    const next = detachAction(layout, item);
    return {
      ...next,
      groups: { ...next.groups, [target]: [...members, item] },
    };
  }
  if (!layout.bar.some(({ id }) => id === target)) return layout;
  const group: TopbarGroup = `group:${crypto.randomUUID()}`;
  const next = replaceItem(detachAction(layout, item), target, [group]);
  return { ...next, groups: { ...next.groups, [group]: [target, item] } };
}

export function ungroupTopbarActions(
  layout: TopbarLayout,
  group: TopbarGroup,
): TopbarLayout {
  const members = layout.groups[group];
  if (!members) return layout;
  const groups = { ...layout.groups };
  delete groups[group];
  return { ...replaceItem(layout, group, members), groups };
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

function parse(value: string | null): TopbarLayout {
  if (value === null) return DEFAULT_TOPBAR_LAYOUT;
  try {
    const stored = JSON.parse(value);
    const oldRight = Array.isArray(stored) ? stored : stored?.pinned;
    if (!Array.isArray(stored?.bar) && !Array.isArray(oldRight))
      return DEFAULT_TOPBAR_LAYOUT;
    const seen = new Set<TopbarItem>();
    let decorations = 0;
    const groups: Partial<Record<TopbarGroup, readonly TopbarAction[]>> = {};
    const items = (entries: unknown[]): TopbarItem[] => {
      const result: TopbarItem[] = [];
      for (const entry of entries) {
        if (typeof entry !== "string") continue;
        if (isTopbarAction(entry)) {
          if (seen.has(entry)) continue;
        } else if (isTopbarGroup(entry)) {
          const members: unknown = stored?.groups?.[entry];
          if (
            !Array.isArray(members) ||
            !/^group:[\w-]{1,48}$/.test(entry) ||
            seen.has(entry)
          )
            continue;
          const unique = [...new Set(members.filter(isTopbarAction))].filter(
            (id) => id !== "more" && !seen.has(id),
          );
          for (const id of unique) seen.add(id);
          if (unique.length < 2) {
            result.push(...unique);
            continue;
          }
          groups[entry] = unique;
        } else {
          if (
            !isTopbarDecoration(entry) ||
            !/^(?:divider|space):[\w-]{1,48}$/.test(entry) ||
            seen.has(entry) ||
            decorations >= DECORATION_LIMIT
          )
            continue;
          decorations++;
        }
        seen.add(entry);
        result.push(entry);
      }
      return result;
    };
    const pinnedAt = (entries: unknown[], at: number) =>
      items(entries).map((id) => ({ id, at }));
    const legacy = !Array.isArray(stored?.leading);
    const bar = Array.isArray(stored?.bar)
      ? (stored.bar as unknown[])
          .flatMap((entry) => {
            if (
              !entry ||
              typeof entry !== "object" ||
              !("id" in entry) ||
              !("at" in entry) ||
              typeof entry.at !== "number" ||
              !Number.isFinite(entry.at)
            )
              return [];
            return pinnedAt([entry.id], Math.min(1, Math.max(0, entry.at)));
          })
          .sort((a, b) => a.at - b.at)
      : [
          ...pinnedAt(legacy ? [...DEFAULT_LEFT] : stored.leading, 0),
          ...pinnedAt(Array.isArray(stored?.center) ? stored.center : [], 0.5),
          ...pinnedAt(
            legacy ? ["previous", "next", "switcher", ...oldRight] : oldRight,
            1,
          ),
        ];
    if (!seen.has("more")) {
      bar.push({ id: "more", at: 1 });
      seen.add("more");
    }
    const overflow = Array.isArray(stored?.overflow)
      ? stored.overflow.filter(isTopbarAction)
      : [];

    return {
      bar,
      groups,
      preferred: bar.find(({ id }) => id === stored?.preferred)?.id,
      overflow: [
        ...new Set<TopbarAction>([...overflow, ...TOPBAR_ACTIONS]),
      ].filter((id) => !seen.has(id)),
    };
  } catch {
    return DEFAULT_TOPBAR_LAYOUT;
  }
}

export function useIssueTopbarPreferences(userId: string) {
  const key = `barynt:issue-topbar:${userId}`;
  const stored = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => null,
  );
  const save = (layout: TopbarLayout) => {
    const value = JSON.stringify(layout);
    try {
      window.localStorage.setItem(key, value);
      unsaved.delete(key);
    } catch {
      unsaved.set(key, value);
    }
    for (const listener of listeners) listener();
  };
  return { layout: parse(stored), save };
}
