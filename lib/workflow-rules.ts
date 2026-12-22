import type { StatusCategory } from "./status-category";

/**
 * Workflow rules (BARY-285): building blocks that sit on a status and decide
 * which moves are allowed, what an issue needs before it may enter, and what
 * happens when it arrives. A status without blocks is free, like before.
 *
 * A rule belongs to the workspace (every project) or to one project, which
 * adds its own on top. All of them apply: a move has to pass every rule.
 *
 * No dependencies, so the board, the pickers, the server actions and the API
 * all decide with the same code.
 */

/** What a rule does, and on which side of a move it looks. */
export const RULE_KINDS = {
  /** Moves out of the status to the listed statuses are locked. */
  block: { group: "transition", side: "from" },
  /** Out of the status only to statuses further along the board. */
  forwardOnly: { group: "transition", side: "from" },
  /** Out of the status never back to a backlog or not-started status. */
  noBack: { group: "transition", side: "from" },
  /** Into the status only from the listed statuses. */
  onlyFrom: { group: "transition", side: "to" },
  /** Into the status from anywhere, whatever the other transition rules say. */
  anywhere: { group: "transition", side: "to" },
  /** Into the status only for people with one of the listed project roles. */
  roles: { group: "condition", side: "to" },
  /** Into the status only once the listed fields are set. */
  fields: { group: "condition", side: "to" },
  /** Into the status only once every sub-issue is closed. */
  subIssuesDone: { group: "condition", side: "to" },
  /** On arrival, assign whoever moved it, if nobody is assigned. */
  assignMover: { group: "automation", side: "to" },
  /** On arrival, if every sibling is in the same category now, the parent
   *  follows into this status. */
  parentFollows: { group: "automation", side: "to" },
} as const satisfies Record<
  string,
  {
    group: "transition" | "condition" | "automation";
    side: "from" | "to";
  }
>;

export type RuleKind = keyof typeof RULE_KINDS;
export type RuleGroup = (typeof RULE_KINDS)[RuleKind]["group"];

export const RULE_KIND_KEYS = Object.keys(RULE_KINDS) as RuleKind[];

export function isRuleKind(value: unknown): value is RuleKind {
  return typeof value === "string" && value in RULE_KINDS;
}

/** Fields a `fields` rule can ask for. */
export const REQUIRED_FIELDS = [
  "assignee",
  "storyPoints",
  "estimate",
  "dueDate",
  "labels",
] as const;
export type RequiredField = (typeof REQUIRED_FIELDS)[number];

export interface RuleConfig {
  /** `block`: the locked targets. */
  targets?: string[];
  /** `onlyFrom`: the allowed sources. */
  from?: string[];
  /** `roles`: project role keys. */
  roles?: string[];
  /** `fields`: what has to be set. */
  fields?: RequiredField[];
}

/** A rule as the client and the evaluator see it. */
export interface WorkflowRuleLite {
  id: string;
  /** null: the workspace's, for every project. */
  projectId: string | null;
  /** The status it sits on (its key). */
  status: string;
  kind: RuleKind;
  config: RuleConfig;
  template: string | null;
}

/** Keeps only what a kind reads, with known values: a rule never carries
 *  junk from a request or an old row. */
export function cleanConfig(kind: RuleKind, raw: unknown): RuleConfig {
  const value = (raw && typeof raw === "object" ? raw : {}) as Record<
    string,
    unknown
  >;
  const strings = (list: unknown) =>
    Array.isArray(list)
      ? [
          ...new Set(
            list.filter(
              (v): v is string =>
                typeof v === "string" && v.length > 0 && v.length <= 64,
            ),
          ),
        ].slice(0, 50)
      : [];
  switch (kind) {
    case "block":
      return { targets: strings(value.targets) };
    case "onlyFrom":
      return { from: strings(value.from) };
    case "roles":
      return { roles: strings(value.roles) };
    case "fields":
      return {
        fields: strings(value.fields).filter((f): f is RequiredField =>
          (REQUIRED_FIELDS as readonly string[]).includes(f),
        ),
      };
    default:
      return {};
  }
}

/** Kinds whose block asks for a choice before it's added. */
export function needsConfig(kind: RuleKind): boolean {
  return (
    kind === "block" ||
    kind === "onlyFrom" ||
    kind === "roles" ||
    kind === "fields"
  );
}

/** The rules that apply to an issue in `projectId`. */
export function rulesIn(
  rules: readonly WorkflowRuleLite[],
  projectId: string | null | undefined,
): WorkflowRuleLite[] {
  return rules.filter((r) => !r.projectId || r.projectId === projectId);
}

interface StatusRef {
  id: string;
  category: StatusCategory;
}

const NOT_STARTED: StatusCategory[] = ["backlog", "unstarted"];

/**
 * Whether the transition rules let an issue go from `from` to `to`. Only the
 * path: roles, fields and sub-issues are `checkMove`'s. `statuses` comes in
 * board order and holds the statuses the issue's project offers.
 */
export function pathAllowed(
  from: string,
  to: string,
  statuses: readonly StatusRef[],
  rules: readonly WorkflowRuleLite[],
): boolean {
  if (from === to) return true;
  // Each scope decides on its own: a project's "anywhere" lifts the project's
  // restrictions, never the workspace's, so a project can only add to them.
  const scopes = new Map<string | null, WorkflowRuleLite[]>();
  for (const rule of rules)
    scopes.set(rule.projectId, [...(scopes.get(rule.projectId) ?? []), rule]);
  for (const scoped of scopes.values())
    if (!scopeAllows(from, to, statuses, scoped)) return false;
  return true;
}

function scopeAllows(
  from: string,
  to: string,
  statuses: readonly StatusRef[],
  rules: readonly WorkflowRuleLite[],
): boolean {
  const into = rules.filter((r) => r.status === to);
  if (into.some((r) => r.kind === "anywhere")) return true;
  for (const rule of into)
    if (rule.kind === "onlyFrom" && !rule.config.from?.includes(from))
      return false;

  const target = statuses.find((s) => s.id === to);
  const fromIndex = statuses.findIndex((s) => s.id === from);
  const toIndex = statuses.findIndex((s) => s.id === to);
  for (const rule of rules) {
    if (rule.status !== from) continue;
    if (rule.kind === "block" && rule.config.targets?.includes(to))
      return false;
    if (
      rule.kind === "forwardOnly" &&
      fromIndex !== -1 &&
      toIndex !== -1 &&
      toIndex < fromIndex
    )
      return false;
    if (
      rule.kind === "noBack" &&
      target &&
      NOT_STARTED.includes(target.category)
    )
      return false;
  }
  return true;
}

/** What `checkMove` needs to know about the issue. Unknown values (`undefined`)
 *  pass: the server knows them and decides. */
export interface MoveSubject {
  status: string;
  project: string;
  assignee?: string | null;
  storyPoints?: number | null;
  estimateHours?: number | null;
  dueDate?: number | string | Date | null;
  labels?: readonly string[];
  /** Sub-issues that aren't closed yet. */
  openSubIssues?: number;
}

/** Who moves it: their role in the issue's project. Managers of the workflow
 *  (`config.manage`) pass every role rule, so they can't lock themselves out. */
export interface MoveActor {
  role: string | null;
  manage?: boolean;
}

export type MoveCheck =
  | { ok: true }
  | { ok: false; reason: "blocked" }
  | { ok: false; reason: "role"; roles: string[] }
  | { ok: false; reason: "subIssues" }
  | { ok: false; reason: "fields"; missing: RequiredField[] };

/** Which of `fields` the issue still lacks. */
export function missingFields(
  issue: MoveSubject,
  fields: readonly RequiredField[],
): RequiredField[] {
  const empty: Record<RequiredField, () => boolean> = {
    assignee: () => issue.assignee === null,
    storyPoints: () => issue.storyPoints === null,
    estimate: () => issue.estimateHours === null,
    dueDate: () => issue.dueDate === null,
    labels: () => issue.labels !== undefined && issue.labels.length === 0,
  };
  return fields.filter((f) => empty[f]());
}

/**
 * Whether `actor` may move `issue` to `to`. In order: the path, the role,
 * the sub-issues, then the fields — the last one is the only reason a dialog
 * can fix, so it comes when nothing else stands in the way.
 */
export function checkMove(
  issue: MoveSubject,
  to: string,
  statuses: readonly StatusRef[],
  allRules: readonly WorkflowRuleLite[],
  actor: MoveActor,
): MoveCheck {
  if (to === issue.status) return { ok: true };
  const rules = rulesIn(allRules, issue.project);
  if (!pathAllowed(issue.status, to, statuses, rules))
    return { ok: false, reason: "blocked" };

  const into = rules.filter((r) => r.status === to);
  for (const rule of into)
    if (
      rule.kind === "roles" &&
      !actor.manage &&
      !(actor.role && rule.config.roles?.includes(actor.role))
    )
      return { ok: false, reason: "role", roles: rule.config.roles ?? [] };

  if (
    into.some((r) => r.kind === "subIssuesDone") &&
    (issue.openSubIssues ?? 0) > 0
  )
    return { ok: false, reason: "subIssues" };

  const wanted = new Set<RequiredField>();
  for (const rule of into)
    if (rule.kind === "fields")
      for (const field of rule.config.fields ?? []) wanted.add(field);
  const missing = missingFields(issue, [...wanted]);
  if (missing.length > 0) return { ok: false, reason: "fields", missing };
  return { ok: true };
}

/** The automations that run when an issue arrives in `to`. */
export function arrivalAutomations(
  to: string,
  projectId: string,
  rules: readonly WorkflowRuleLite[],
): RuleKind[] {
  return rulesIn(rules, projectId)
    .filter((r) => r.status === to && RULE_KINDS[r.kind].group === "automation")
    .map((r) => r.kind);
}

// ─── Templates ──────────────────────────────────────────────────────────────

export const TEMPLATE_KEYS = [
  "free",
  "review",
  "stepwise",
  "approval",
] as const;
export type TemplateKey = (typeof TEMPLATE_KEYS)[number];

export function isTemplateKey(value: unknown): value is TemplateKey {
  return (
    typeof value === "string" &&
    (TEMPLATE_KEYS as readonly string[]).includes(value)
  );
}

export interface RuleDraft {
  status: string;
  kind: RuleKind;
  config: RuleConfig;
}

/**
 * The blocks a template puts on `statuses` (board order, the scope's). It
 * goes by category, never by key, so it fits any workspace's own statuses:
 * - review: Done only from the review status (the last started one), no
 *   way back from review, an assignee before work starts;
 * - stepwise: no way back once started, canceling always works;
 * - approval: Done only for project admins, with an assignee and every
 *   sub-issue closed.
 */
export function templateRules(
  template: TemplateKey,
  statuses: readonly StatusRef[],
): RuleDraft[] {
  const of = (category: StatusCategory) =>
    statuses.filter((s) => s.category === category);
  const started = of("started");
  const completed = of("completed");
  const canceled = of("canceled");
  const drafts: RuleDraft[] = [];
  const add = (status: string, kind: RuleKind, config: RuleConfig = {}) =>
    drafts.push({ status, kind, config });

  switch (template) {
    case "free":
      break;
    case "review": {
      const review = started.length > 1 ? started[started.length - 1] : null;
      if (started[0]) add(started[0].id, "fields", { fields: ["assignee"] });
      if (review) {
        add(review.id, "noBack");
        for (const done of completed)
          add(done.id, "onlyFrom", { from: [review.id] });
      }
      break;
    }
    case "stepwise":
      for (const s of [...started, ...completed]) add(s.id, "noBack");
      for (const s of canceled) add(s.id, "anywhere");
      break;
    case "approval":
      for (const done of completed) {
        add(done.id, "roles", { roles: ["project_admin"] });
        add(done.id, "fields", { fields: ["assignee"] });
        add(done.id, "subIssuesDone");
      }
      break;
  }
  return drafts;
}
