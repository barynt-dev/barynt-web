import { CUSTOM_FIELD_ICONS } from "@/lib/custom-fields/icons";

// The icons a status, priority or issue type can carry (BARY-282): the
// status circles and priority signs first, then the custom field icons.
// Written out as literals for the icon bundle (see CLAUDE.md, "Icons");
// after adding one, run `bun run icons:build`.

export const WORKFLOW_ONLY_ICONS = [
  // The defaults (BARY-298) first.
  "lucide:inbox",
  "lucide:list-todo",
  "lucide:timer",
  "lucide:scan-eye",
  "lucide:ban",
  "lucide:minus",
  "lucide:chevron-down",
  "lucide:equal",
  "lucide:chevron-up",
  "lucide:flame",
  "lucide:sparkles",
  "lucide:bug",
  "lucide:trending-up",
  "lucide:square-check-big",
  "lucide:wrench",
  "lucide:circle-dashed",
  "lucide:circle",
  "lucide:circle-dot",
  "lucide:circle-ellipsis",
  "lucide:circle-pause",
  "lucide:circle-play",
  "lucide:circle-alert",
  "lucide:circle-check",
  "lucide:circle-check-big",
  "lucide:circle-x",
  "lucide:circle-slash",
  "lucide:ellipsis",
  "lucide:signal-low",
  "lucide:signal-medium",
  "lucide:signal-high",
  "lucide:signal",
  "lucide:triangle-alert",
  "lucide:octagon-alert",
  "lucide:arrow-up",
  "lucide:arrow-down",
  "lucide:chevrons-up",
  "lucide:snowflake",
  "lucide:diamond",
  "lucide:square",
  "lucide:triangle",
  "lucide:square-check",
  "lucide:book-open",
] as const;

export const WORKFLOW_ICONS: readonly string[] = [
  ...new Set<string>([...WORKFLOW_ONLY_ICONS, ...CUSTOM_FIELD_ICONS]),
];

export function isWorkflowIcon(value: unknown): value is string {
  return typeof value === "string" && WORKFLOW_ICONS.includes(value);
}
