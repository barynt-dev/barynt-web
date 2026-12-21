import {
  DEFAULT_ISSUE_LAYOUT,
  type IssueBuiltinField,
  issueLayoutSchema,
} from "@/features/issues/widgets/model/issue-layout";
import { publicIssueFields } from "@/features/issues/widgets/model/issue-public";
import {
  DETAIL_FIELD_KEYS,
  type DetailFieldKey,
  visibleDetailFields,
} from "@/features/projects/detail-fields";
import {
  type CustomFieldType,
  type DateMode,
  type FieldValue,
  type NumberMode,
  narrowFieldValue,
  toOptions,
} from "@/lib/custom-fields";
import { db } from "@/lib/db";
import { publicIssueWhere } from "@/lib/issue-share";
import { toDoc } from "@/lib/richtext/doc";
import type { PMDoc } from "@/lib/richtext/types";
import { resolveAvatarUrl } from "@/lib/storage";
import { priorityIcon, statusIcon } from "@/lib/workflow-values";
import { projectWorkflowValues } from "./lookups";

/** A minimal, deliberately incomplete projection for the public issue page
 *  — no `access`, no internal ids in the response except the ones the
 *  display itself needs. The page must be structurally incapable of
 *  rendering any editing UI. */
/** Enough for `components/ui/atoms/Avatar` (`PersonAvatarData`) — defined
 *  locally here instead of imported from there, so this query doesn't pick
 *  up a UI dependency. */
interface PublicPerson {
  firstName: string;
  lastName: string;
  color: string;
  image?: string;
}

async function toPerson<
  T extends {
    firstName: string;
    lastName: string;
    color: string;
    image: string | null;
    avatarKey: string | null;
  },
>(u: T): Promise<PublicPerson> {
  return {
    firstName: u.firstName,
    lastName: u.lastName,
    color: u.color,
    image: (await resolveAvatarUrl(u.avatarKey)) ?? u.image ?? undefined,
  };
}

export interface PublicSharedIssue {
  identifier: string;
  /** For the way back into the app if the viewing person already has
   *  access (`SharedIssuePage`, redirect via `getIssueByRef`). */
  workspaceId: string;
  title: string;
  description: PMDoc;
  /** `key`/`level`: the workspace's own ids, for the same icons as in the
   *  app (`StatusIcon`, `PriorityIcon`, `TypeIcon`). */
  /** `icon` is already resolved (own icon, else by category or rank): the
   *  public page has no workspace values to look it up in (BARY-281). */
  status: { key: string; name: string; color: string; icon: string } | null;
  priority: {
    level: number;
    name: string;
    color: string;
    icon: string;
    urgent: boolean;
  } | null;
  type: {
    key: string;
    name: string;
    color: string;
    icon: string | null;
  } | null;
  labels: { id: string; name: string; color: string }[];
  projectName: string;
  workspaceName: string;
  assignee: PublicPerson | null;
  reporter: PublicPerson;
  /** Who created the link — `null` if the account has since been removed
   *  (`onDelete: SetNull`). */
  sharedBy: PublicPerson | null;
  sharedAt: Date | null;
  expiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  comments: {
    id: string;
    body: PMDoc;
    author: PublicPerson;
    created: Date;
  }[];
  /** Which parts the project's layout puts on the public page — each
   *  widget's "Show on the public page" switch (`issue-public.ts`). What is
   *  off isn't even loaded: its value above stays empty. */
  shown: PublicIssueParts;
  /** The planning fields that are shown; `null` where the issue has none. */
  planning: {
    dueDate?: Date | null;
    storyPoints?: number | null;
    estimate?: { hours: number; unit: EstimateUnit } | null;
  };
  /** The custom fields that are shown and have a value, in layout order. */
  customFields: PublicFieldValue[];
}

export type PublicIssuePart = Extract<
  IssueBuiltinField,
  | "title"
  | "description"
  | "assignee"
  | "status"
  | "type"
  | "priority"
  | "labels"
  | "project"
  | "creator"
  | "created"
  | "updated"
  | "comments"
>;
export type PublicIssueParts = Record<PublicIssuePart, boolean>;

export interface PublicFieldValue {
  id: string;
  name: string;
  icon: string | null;
  type: CustomFieldType;
  value: FieldValue;
  /** SELECT and MULTI_SELECT: the chosen ones' labels and colours. */
  choices?: { label: string; color: string | null }[];
  /** USER: the person. */
  person?: PublicPerson;
  /** URL: the link's own title. */
  title?: string | null;
  dateMode: DateMode;
  numberMode: NumberMode;
  numberDecimals: number | null;
  numberUnit: string | null;
}

type EstimateUnit = "hours" | "days" | "weeks" | "months" | "years";
const ESTIMATE_UNITS: readonly string[] = [
  "hours",
  "days",
  "weeks",
  "months",
  "years",
];

const PUBLIC_PARTS: readonly PublicIssuePart[] = [
  "title",
  "description",
  "assignee",
  "status",
  "type",
  "priority",
  "labels",
  "project",
  "creator",
  "created",
  "updated",
  "comments",
];

/**
 * The fields the project's shared layout puts on the public page: the
 * project's default, else the workspace's, else the standard one — never a
 * person's own layout. Fields the project turned off stay off.
 */
async function publicFieldsFor(
  workspaceId: string,
  projectId: string,
  hiddenDetailFields: string[],
) {
  const keys = [
    JSON.stringify(["project", projectId]),
    JSON.stringify(["workspace", workspaceId]),
  ];
  const rows = await db.issueLayoutSetting.findMany({
    where: { key: { in: keys } },
    select: { key: true, layout: true },
  });
  let layout = DEFAULT_ISSUE_LAYOUT;
  for (const key of keys) {
    const parsed = issueLayoutSchema.safeParse(
      rows.find((row) => row.key === key)?.layout,
    );
    if (parsed.success) {
      layout = parsed.data;
      break;
    }
  }
  const fields = publicIssueFields(layout);
  const visible = visibleDetailFields(hiddenDetailFields);
  // A field the project turned off ("Fields" settings) stays off here.
  for (const field of fields.builtins) {
    if (isDetailField(field) && !visible.has(field))
      fields.builtins.delete(field);
  }
  return {
    ...fields,
    // A custom field turned off there is stored as `cf:<id>`.
    customFields: fields.customFields.filter(
      (id) => !hiddenDetailFields.includes(`cf:${id}`),
    ),
  };
}

function isDetailField(field: string): field is DetailFieldKey {
  return (DETAIL_FIELD_KEYS as readonly string[]).includes(field);
}

// Keep the full query scoped to accessible issues. On failure, only
// inspect expiry, never the project, owner or reason for a suspension.
export async function resolvePublicLink(token: string, now = new Date()) {
  const issue = await getIssueByShareToken(token, now);
  if (issue) return { issue, reason: null } as const;
  const link = token
    ? await db.issue.findUnique({
        where: { shareToken: token },
        select: { shareTokenExpiresAt: true },
      })
    : null;
  if (!link) return { issue: null, reason: "invalid" } as const;
  // Expiry is permanent even when a temporary restriction is lifted.
  return {
    issue: null,
    reason:
      link.shareTokenExpiresAt && link.shareTokenExpiresAt <= now
        ? "expired"
        : "blocked",
  } as const;
}

export async function getIssueByShareToken(
  token: string,
  now: Date = new Date(),
): Promise<PublicSharedIssue | null> {
  if (!token) return null;

  const personSelect = {
    firstName: true,
    lastName: true,
    color: true,
    image: true,
    avatarKey: true,
  } as const;

  const issue = await db.issue.findUnique({
    where: { shareToken: token, ...publicIssueWhere },
    select: {
      id: true,
      projectId: true,
      key: true,
      title: true,
      description: true,
      status: true,
      priority: true,
      type: true,
      labels: true,
      created: true,
      updated: true,
      dueDate: true,
      storyPoints: true,
      estimateHours: true,
      estimateUnit: true,
      shareTokenCreatedAt: true,
      shareTokenExpiresAt: true,
      assignee: { select: personSelect },
      reporter: { select: personSelect },
      sharedBy: { select: personSelect },
      project: {
        select: {
          name: true,
          prefix: true,
          workspaceId: true,
          hiddenDetailFields: true,
          workspace: { select: { name: true } },
        },
      },
    },
  });
  if (!issue) return null;
  if (issue.shareTokenExpiresAt && issue.shareTokenExpiresAt <= now)
    return null;

  const fields = await publicFieldsFor(
    issue.project.workspaceId,
    issue.projectId,
    issue.project.hiddenDetailFields,
  );
  const on = (field: IssueBuiltinField) => fields.builtins.has(field);
  const shown = Object.fromEntries(
    PUBLIC_PARTS.map((part) => [part, on(part)]),
  ) as PublicIssueParts;

  const [{ statuses, priorities, types }, labelRows] = await Promise.all([
    projectWorkflowValues(issue.project.workspaceId, issue.projectId),
    on("labels") && issue.labels.length > 0
      ? db.label.findMany({
          where: { id: { in: issue.labels } },
          select: { id: true, name: true, color: true },
        })
      : Promise.resolve([]),
  ]);

  const status = on("status")
    ? (statuses.find((s) => s.id === issue.status) ?? null)
    : null;
  const priority = on("priority")
    ? (priorities.find((p) => p.id === issue.priority) ?? null)
    : null;
  const type = on("type")
    ? (types.find((t) => t.id === issue.type) ?? null)
    : null;

  const [comments, customFields] = await Promise.all([
    on("comments")
      ? db.comment.findMany({
          where: { issueId: issue.id },
          orderBy: { created: "asc" },
          select: {
            id: true,
            body: true,
            created: true,
            author: { select: personSelect },
          },
        })
      : Promise.resolve([]),
    publicFieldValues(
      issue.id,
      issue.project.workspaceId,
      issue.projectId,
      fields.customFields,
    ),
  ]);

  return {
    identifier: `${issue.project.prefix}-${issue.key}`,
    workspaceId: issue.project.workspaceId,
    title: on("title") ? issue.title : "",
    description: toDoc(on("description") ? issue.description : null),
    status: status
      ? {
          key: issue.status,
          name: status.name,
          color: status.color,
          icon: statusIcon(status),
        }
      : null,
    priority: priority
      ? {
          level: issue.priority,
          name: priority.name,
          color: priority.color,
          icon: priorityIcon(issue.priority, priorities),
          urgent: !!priority.urgent,
        }
      : null,
    type: type
      ? {
          key: issue.type,
          name: type.name,
          color: type.color,
          icon: type.icon ?? null,
        }
      : null,
    labels: labelRows,
    projectName: issue.project.name,
    workspaceName: issue.project.workspace.name,
    assignee:
      on("assignee") && issue.assignee ? await toPerson(issue.assignee) : null,
    reporter: await toPerson(issue.reporter),
    sharedBy: issue.sharedBy ? await toPerson(issue.sharedBy) : null,
    sharedAt: issue.shareTokenCreatedAt,
    expiresAt: issue.shareTokenExpiresAt,
    createdAt: issue.created,
    updatedAt: issue.updated,
    shown,
    planning: {
      ...(on("dueDate") && { dueDate: issue.dueDate }),
      ...(on("storyPoints") && { storyPoints: issue.storyPoints }),
      ...(on("estimateHours") && {
        estimate:
          issue.estimateHours === null
            ? null
            : {
                hours: issue.estimateHours,
                unit: (ESTIMATE_UNITS.includes(issue.estimateUnit ?? "")
                  ? issue.estimateUnit
                  : "hours") as EstimateUnit,
              },
      }),
    },
    customFields,
    comments: await Promise.all(
      comments.map(async (c) => ({
        id: c.id,
        body: toDoc(c.body),
        author: await toPerson(c.author),
        created: c.created,
      })),
    ),
  };
}

/**
 * The values of the custom fields the public page shows, ready to render:
 * a choice by its label, a person by name. Fields without a value are left
 * out, as on the issue page.
 */
async function publicFieldValues(
  issueId: string,
  workspaceId: string,
  projectId: string,
  ids: string[],
): Promise<PublicFieldValue[]> {
  if (ids.length === 0) return [];
  const [defs, values] = await Promise.all([
    db.customField.findMany({
      where: {
        id: { in: ids },
        workspaceId,
        archivedAt: null,
        OR: [{ projectId: null }, { projectId }],
      },
    }),
    db.issueFieldValue.findMany({
      where: { issueId, fieldId: { in: ids } },
      select: { fieldId: true, value: true, title: true },
    }),
  ]);
  const userIds = defs
    .filter((d) => d.type === "USER")
    .map((d) => values.find((v) => v.fieldId === d.id)?.value)
    .filter((v): v is string => typeof v === "string");
  const users = userIds.length
    ? await db.user.findMany({
        where: { id: { in: userIds } },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          color: true,
          image: true,
          avatarKey: true,
        },
      })
    : [];

  const out: PublicFieldValue[] = [];
  for (const id of ids) {
    const def = defs.find((d) => d.id === id);
    const row = values.find((v) => v.fieldId === id);
    const value = narrowFieldValue(row?.value);
    if (!def || value === null || (Array.isArray(value) && !value.length))
      continue;
    const options = toOptions(def.options);
    const chosen = Array.isArray(value) ? value : [String(value)];
    const user =
      def.type === "USER" ? users.find((u) => u.id === value) : undefined;
    if (def.type === "USER" && !user) continue;
    out.push({
      id: def.id,
      name: def.name,
      icon: def.icon,
      type: def.type,
      value,
      ...((def.type === "SELECT" || def.type === "MULTI_SELECT") && {
        choices: chosen.map((choice) => {
          const option = options.find((o) => o.id === choice);
          return {
            label: option?.label ?? choice,
            color: option?.color ?? null,
          };
        }),
      }),
      ...(user && { person: await toPerson(user) }),
      ...(def.type === "URL" && { title: row?.title ?? null }),
      dateMode: def.dateMode,
      numberMode: def.numberMode,
      numberDecimals: def.numberDecimals,
      numberUnit: def.numberUnit,
    });
  }
  return out;
}
