// ─── Hidden board columns / list groups (BARY-47) ──────────────────────────
//
// Dependency-free like `card-fields.ts`: the server validates what it stores,
// the UI decides what to draw. An entry is `"<groupKey>:<groupId>"`, so
// switching the grouping (status → priority) neither hides the wrong groups
// nor loses the choice made under the other grouping.

import type { GroupDef, GroupKey } from "@/features/issues/views/group";

/** Generous upper bounds — a stored list is user input, not a trusted one. */
const MAX_ENTRIES = 200;
const MAX_ENTRY_LENGTH = 120;

export function hiddenGroupEntry(key: GroupKey, groupId: string): string {
  return `${key}:${groupId}`;
}

/** Drops anything that isn't a plausible entry, and duplicates. */
export function sanitizeHiddenGroups(hidden: unknown): string[] {
  if (!Array.isArray(hidden)) return [];
  const entries = hidden.filter(
    (entry): entry is string =>
      typeof entry === "string" &&
      entry.length > 0 &&
      entry.length <= MAX_ENTRY_LENGTH,
  );
  return [...new Set(entries)].slice(0, MAX_ENTRIES);
}

/** Which view a list of hidden groups belongs to. */
export type GroupView = "board" | "list";

/**
 * Off by default on the board: a status that isn't a workflow column
 * (Canceled) would only be a column of its own that nobody asked for. The
 * list shows it whenever issues are in it, as it always has. Turning such a
 * group on is stored as `"+<entry>"`, the opposite of a hidden one.
 */
function hiddenByDefault(group: GroupDef, view: GroupView): boolean {
  return view === "board" && group.key === "status" && !group.alwaysShow;
}

/** Whether this person doesn't see `group` in `view` — their choice, or the default. */
export function isGroupHidden(
  list: string[],
  group: GroupDef,
  view: GroupView,
): boolean {
  const entry = hiddenGroupEntry(group.key, group.id);
  if (list.includes(entry)) return true;
  return hiddenByDefault(group, view) && !list.includes(`+${entry}`);
}

/** The list after flipping `group`'s visibility — only ever stores a deviation from the default. */
export function toggleGroupHidden(
  list: string[],
  group: GroupDef,
  view: GroupView,
): string[] {
  const entry = hiddenGroupEntry(group.key, group.id);
  const hiddenNow = isGroupHidden(list, group, view);
  const rest = list.filter((e) => e !== entry && e !== `+${entry}`);
  const byDefault = hiddenByDefault(group, view);
  if (hiddenNow) return byDefault ? [...rest, `+${entry}`] : rest;
  return byDefault ? rest : [...rest, entry];
}

/**
 * Groups `list` hides that `defs` doesn't know, for the view settings
 * (BARY-336). They build their groups without the issues, so an assignee
 * group of someone removed from the workspace — or a story-point value
 * outside the usual scale — would be hidden on the board and list and
 * missing from the settings, with no way back. Such an entry comes back as
 * a group of its own, placed before "none"; stale entries of a deleted
 * status, type or project stay out, they hide nothing.
 */
export function withHiddenOrphans(
  defs: GroupDef[],
  key: GroupKey,
  list: string[],
  formerMemberLabel: string,
): GroupDef[] {
  if (key !== "assignee" && key !== "storyPoints") return defs;
  const known = new Set(defs.map((d) => d.id));
  const prefix = `${key}:`;
  const orphans = [
    ...new Set(
      list
        .filter((e) => e.startsWith(prefix))
        .map((e) => e.slice(prefix.length))
        .filter((id) => id && !known.has(id)),
    ),
  ];
  if (orphans.length === 0) return defs;
  const extra: GroupDef[] =
    key === "assignee"
      ? orphans.map((id, i) => ({
          key,
          id,
          label:
            orphans.length > 1
              ? `${formerMemberLabel} ${i + 1}`
              : formerMemberLabel,
          former: true,
          alwaysShow: false,
        }))
      : orphans
          .filter((id) => /^\d+$/.test(id))
          .map((id) => ({ key, id, label: id, alwaysShow: false }));
  const none = defs.findIndex((d) => d.id === "none");
  return none < 0
    ? [...defs, ...extra]
    : [...defs.slice(0, none), ...extra, ...defs.slice(none)];
}
