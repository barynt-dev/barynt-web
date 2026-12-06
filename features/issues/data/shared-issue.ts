import { db } from "@/lib/db";
import { toDoc } from "@/lib/richtext/doc";
import type { PMDoc } from "@/lib/richtext/types";
import { resolveAvatarUrl } from "@/lib/storage";
import { getIssueTypes, getPriorities, getStatuses } from "./lookups";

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
  status: { name: string; color: string } | null;
  priority: { name: string; color: string } | null;
  type: { name: string; color: string } | null;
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
}

/**
 * Resolves a public issue link. `null` means the same thing in every case:
 * unknown, disabled, expired, or never-activated token — the same
 * restraint as `openInvitation`/`resolveInviteLink`.
 */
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
    where: { shareToken: token },
    select: {
      key: true,
      title: true,
      description: true,
      status: true,
      priority: true,
      type: true,
      labels: true,
      created: true,
      updated: true,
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
          workspace: { select: { name: true } },
        },
      },
      comments: {
        orderBy: { created: "asc" },
        select: {
          id: true,
          body: true,
          created: true,
          author: { select: personSelect },
        },
      },
    },
  });
  if (!issue) return null;
  if (issue.shareTokenExpiresAt && issue.shareTokenExpiresAt <= now)
    return null;

  const [statuses, priorities, types, labelRows] = await Promise.all([
    getStatuses(issue.project.workspaceId),
    getPriorities(issue.project.workspaceId),
    getIssueTypes(issue.project.workspaceId),
    issue.labels.length > 0
      ? db.label.findMany({
          where: { id: { in: issue.labels } },
          select: { id: true, name: true, color: true },
        })
      : Promise.resolve([]),
  ]);

  const status = statuses.find((s) => s.id === issue.status) ?? null;
  const priority = priorities.find((p) => p.id === issue.priority) ?? null;
  const type = types.find((t) => t.id === issue.type) ?? null;

  return {
    identifier: `${issue.project.prefix}-${issue.key}`,
    workspaceId: issue.project.workspaceId,
    title: issue.title,
    description: toDoc(issue.description),
    status: status ? { name: status.name, color: status.color } : null,
    priority: priority ? { name: priority.name, color: priority.color } : null,
    type: type ? { name: type.name, color: type.color } : null,
    labels: labelRows,
    projectName: issue.project.name,
    workspaceName: issue.project.workspace.name,
    assignee: issue.assignee ? await toPerson(issue.assignee) : null,
    reporter: await toPerson(issue.reporter),
    sharedBy: issue.sharedBy ? await toPerson(issue.sharedBy) : null,
    sharedAt: issue.shareTokenCreatedAt,
    expiresAt: issue.shareTokenExpiresAt,
    createdAt: issue.created,
    updatedAt: issue.updated,
    comments: await Promise.all(
      issue.comments.map(async (c) => ({
        id: c.id,
        body: toDoc(c.body),
        author: await toPerson(c.author),
        created: c.created,
      })),
    ),
  };
}
