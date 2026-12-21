import type { StatusCategory } from "./status-category";

/**
 * Rules for a workspace's own statuses and priorities (BARY-281): which status
 * a new issue starts in, which counts as "done", what "no priority" is, which
 * icon a value shows. Each rule goes by a value's category, position or flags,
 * never by its key, because a workspace can rename, add and remove values.
 *
 * No dependencies, so client components, server code and tests can all use it.
 */

/** The fields of a status these rules read. `id` is the key issues store. */
export interface StatusLike {
  id: string;
  category: StatusCategory;
  isDefault?: boolean;
  icon?: string | null;
  projectId?: string | null;
  hiddenIn?: string[];
}

/** The fields of a priority these rules read. `id` is the level. */
export interface PriorityLike {
  id: number;
  urgent?: boolean;
  icon?: string | null;
  projectId?: string | null;
  hiddenIn?: string[];
}

/**
 * Whether a value can be picked in `projectId`. A workspace-wide value can be
 * picked unless that project hides it; a project-only value only in its own
 * project. Without a project, only workspace-wide values count.
 */
export function offeredIn(
  value: { projectId?: string | null; hiddenIn?: string[] },
  projectId?: string | null,
): boolean {
  if (value.projectId) return value.projectId === projectId;
  return !projectId || !value.hiddenIn?.includes(projectId);
}

/**
 * The values a picker for an issue in `projectId` lists: those the project
 * offers, plus `current` — an issue keeps a value its project has hidden
 * since, and still shows it as chosen (BARY-283).
 */
export function pickable<
  T extends {
    id: string | number;
    projectId?: string | null;
    hiddenIn?: string[];
  },
>(
  values: readonly T[],
  projectId: string | null | undefined,
  current?: T["id"],
): T[] {
  return values.filter((v) => v.id === current || offeredIn(v, projectId));
}

/** Order in which a new issue looks for its first status. */
const START_CATEGORIES: StatusCategory[] = ["backlog", "unstarted"];

/**
 * The status a new issue starts in. In order:
 * 1. the one marked as default;
 * 2. the first `backlog` status;
 * 3. the first `unstarted` status;
 * 4. the first status at all.
 *
 * Only statuses offered in `projectId` count. `statuses` comes in board order.
 */
export function defaultStatusId(
  statuses: readonly StatusLike[],
  projectId?: string | null,
): string | undefined {
  const offered = statuses.filter((s) => offeredIn(s, projectId));
  // A project's own default wins over the workspace's.
  const marked =
    offered.find((s) => s.isDefault && s.projectId) ??
    offered.find((s) => s.isDefault);
  if (marked) return marked.id;
  for (const category of START_CATEGORIES) {
    const found = offered.find((s) => s.category === category);
    if (found) return found.id;
  }
  return offered[0]?.id;
}

/**
 * The first status of `category` in board order, for an action that jumps to
 * one, such as "mark as done" with `completed`.
 */
export function firstStatusIn(
  statuses: readonly StatusLike[],
  category: StatusCategory,
  projectId?: string | null,
): string | undefined {
  return statuses.find(
    (s) => s.category === category && offeredIn(s, projectId),
  )?.id;
}

/**
 * The status the "In review" metric counts: the last `started` status in
 * board order, but only if there are at least two. A single `started` status
 * means work in progress, and "In progress" already counts that.
 */
export function reviewStatusId(
  statuses: readonly StatusLike[],
): string | undefined {
  const started = statuses.filter((s) => s.category === "started");
  return started.length > 1 ? started[started.length - 1].id : undefined;
}

/**
 * Level 0 means "no priority". It is `Issue.priority`'s database default,
 * so every workspace keeps it whatever it calls that priority.
 */
export const NO_PRIORITY = 0;

export function isNoPriority(level: number | null | undefined): boolean {
  return !level || level === NO_PRIORITY;
}

/**
 * The levels the dashboard's "Needs attention" list counts as important:
 * every urgent priority, plus the highest priority that isn't urgent.
 * With the default priorities that is High and Urgent.
 */
export function attentionLevels(priorities: readonly PriorityLike[]): number[] {
  const real = priorities.filter((p) => !isNoPriority(p.id));
  const urgent = real.filter((p) => p.urgent).map((p) => p.id);
  const below = real
    .filter((p) => !p.urgent)
    .map((p) => p.id)
    .sort((a, b) => b - a)[0];
  return below === undefined ? urgent : [...urgent, below];
}

// ─── Icons ───────────────────────────────────────────────────────────────────
//
// A value shows its own `icon`. If it has none, the icon comes from its
// category (statuses) or its rank (priorities). Every name is written out
// here as a literal so the icon bundle includes it (see CLAUDE.md, "Icons").

/** Status icons by category. They stay in lucide's circle family, so the
 *  glyphs line up as a column in the board and list views. */
export const STATUS_CATEGORY_ICONS: Record<StatusCategory, string> = {
  backlog: "lucide:circle-dashed",
  unstarted: "lucide:circle",
  started: "lucide:circle-dot",
  completed: "lucide:circle-check",
  canceled: "lucide:circle-x",
};

export const FALLBACK_STATUS_ICON = "lucide:circle";

export function statusIcon(
  status: Pick<StatusLike, "icon" | "category"> | null | undefined,
): string {
  return (
    status?.icon ||
    (status ? STATUS_CATEGORY_ICONS[status.category] : undefined) ||
    FALLBACK_STATUS_ICON
  );
}

/** Priority icons by rank. "Urgent" leaves the signal family on purpose, so
 *  it stands out. */
export const PRIORITY_ICONS = {
  none: "lucide:ellipsis",
  low: "lucide:signal-low",
  medium: "lucide:signal-medium",
  high: "lucide:signal-high",
  urgent: "lucide:triangle-alert",
} as const;

/** How a priority's icon is toned (see `issueIcons.module.scss`). */
export type PriorityTone = "none" | "urgent" | "level";

export function priorityTone(
  level: number,
  priority?: PriorityLike | null,
): PriorityTone {
  if (isNoPriority(level)) return "none";
  return priority?.urgent ? "urgent" : "level";
}

/**
 * A priority's icon: its own icon, or one picked by rank. A priority marked
 * urgent gets the alert icon. The other priorities share the signal bars by
 * where they rank among themselves: the lowest third gets one bar, the middle
 * third two, the highest third three. Ranked among the workspace-wide
 * priorities only (plus this one, if it is project-only), so a project's own
 * levels don't change the icons elsewhere, and everyone sees the same icon
 * whichever projects they can open. An unknown level gets the "no priority"
 * icon.
 */
export function priorityIcon(
  level: number,
  priorities: readonly PriorityLike[],
): string {
  const own = priorities.find((p) => p.id === level);
  if (own?.icon) return own.icon;
  if (isNoPriority(level) || !own) return PRIORITY_ICONS.none;
  if (own.urgent) return PRIORITY_ICONS.urgent;
  const ranked = priorities
    .filter(
      (p) =>
        !p.urgent && !isNoPriority(p.id) && (!p.projectId || p.id === level),
    )
    .map((p) => p.id)
    .sort((a, b) => a - b);
  if (ranked.length <= 1) return PRIORITY_ICONS.medium;
  const share = ranked.indexOf(level) / (ranked.length - 1);
  return share < 1 / 3
    ? PRIORITY_ICONS.low
    : share > 2 / 3
      ? PRIORITY_ICONS.high
      : PRIORITY_ICONS.medium;
}
