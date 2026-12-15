import {
  type FieldValue,
  narrowFieldValue,
  titleKey,
} from "@/lib/custom-fields";
import { issueShareUrl } from "@/lib/issue-share";
import {
  type ResolvedAttachmentRef,
  withResolvedAttachments,
} from "@/lib/richtext/attachments";
import { toDoc } from "@/lib/richtext/doc";
import { resolveAttachmentUrl } from "@/lib/storage";
import type {
  ContentSource,
  EstimateUnit,
  Issue,
  IssueAttachment,
} from "@/types";

// ── Shared DB → client mappers ────────────────────────────────────────────────
export function mapIssue(
  i: {
    id: string;
    key: number;
    title: string;
    status: string;
    priority: number;
    // `JsonValue` from the database: whatever's in the column is arbitrary
    // JSON at first. `toDoc` turns it into a valid document — or an empty
    // one, if the row is corrupted.
    description: unknown;
    type: string;
    labels: string[];
    rank: number;
    assigneeId: string | null;
    reporterId: string;
    projectId: string;
    created: Date;
    updated: Date;
    dueDate: Date | null;
    storyPoints: number | null;
    estimateHours: number | null;
    estimateUnit: string | null;
    source: ContentSource;
    comments: {
      id: string;
      body: unknown;
      authorId: string;
      created: Date;
      updated: Date | null;
      parentId: string | null;
      reactions: { userId: string; emoji: string }[];
      source: ContentSource;
    }[];
    shareToken?: string | null;
    shareTokenExpiresAt?: Date | null;
    fieldValues?: { fieldId: string; value: unknown; title?: string | null }[];
  },
  // For `reactedByMe` — whoever isn't logged in (there are no public calls
  // here, but the type stays honest) sees no reaction as their own.
  viewerId: string | null,
): Issue {
  return {
    id: i.id,
    key: i.key,
    title: i.title,
    status: i.status,
    priority: i.priority,
    description: toDoc(i.description),
    type: i.type,
    labels: i.labels,
    rank: i.rank,
    assignee: i.assigneeId,
    reporter: i.reporterId,
    project: i.projectId,
    created: i.created.getTime(),
    updated: i.updated.getTime(),
    dueDate: i.dueDate ? i.dueDate.getTime() : null,
    storyPoints: i.storyPoints,
    estimateHours: i.estimateHours,
    estimateUnit: i.estimateUnit as EstimateUnit | null,
    source: i.source,
    comments: i.comments.map((c) => ({
      id: c.id,
      body: toDoc(c.body),
      author: c.authorId,
      time: c.created.getTime(),
      updated: c.updated ? c.updated.getTime() : null,
      parentId: c.parentId,
      reactions: groupReactions(c.reactions, viewerId),
      source: c.source,
    })),
    shareUrl:
      i.shareToken &&
      (!i.shareTokenExpiresAt || i.shareTokenExpiresAt > new Date())
        ? issueShareUrl(i.shareToken)
        : null,
    fieldValues: fieldValuesOf(i.fieldValues),
  };
}

/** The `IssueFieldValue` rows of one issue as `{ fieldId: value }`. */
function fieldValuesOf(
  rows:
    | { fieldId: string; value: unknown; title?: string | null }[]
    | undefined,
): Record<string, FieldValue> {
  const out: Record<string, FieldValue> = {};
  for (const row of rows ?? []) {
    const value = narrowFieldValue(row.value);
    if (value === null) continue;
    out[row.fieldId] = value;
    // A link's own title, beside its value.
    if (row.title) out[titleKey(row.fieldId)] = row.title;
  }
  return out;
}

/** Raw reaction rows grouped by emoji — the comment bar only shows the
 *  summary, never the individual people behind it. */
function groupReactions(
  reactions: { userId: string; emoji: string }[],
  viewerId: string | null,
): { emoji: string; count: number; reactedByMe: boolean }[] {
  const byEmoji = new Map<string, { count: number; reactedByMe: boolean }>();
  for (const r of reactions) {
    const entry = byEmoji.get(r.emoji) ?? { count: 0, reactedByMe: false };
    entry.count += 1;
    if (viewerId && r.userId === viewerId) entry.reactedByMe = true;
    byEmoji.set(r.emoji, entry);
  }
  return [...byEmoji.entries()].map(([emoji, v]) => ({ emoji, ...v }));
}

/**
 * Resolves an issue's attachments — only for the two genuine detail-view
 * loaders (`getIssueById`, `getIssueByRef`), not for the board/list
 * (`getIssuesByProject`, `getMyIssues`): the full description is never
 * rendered there, so extra storage calls would be wasted.
 *
 * `kind: "file"` needs a presigned URL (`resolveAttachmentUrl`, generated
 * fresh per render like avatars, no cache); `kind: "link"` already carries
 * the finished external address in the column.
 */
export async function resolveIssueAttachments(
  rows: {
    id: string;
    kind: string;
    name: string;
    key: string | null;
    url: string | null;
    mimeType: string | null;
    size: number | null;
    created: Date;
    authorId: string;
  }[],
): Promise<IssueAttachment[]> {
  return Promise.all(
    rows.map(async (a) => ({
      id: a.id,
      kind: a.kind === "link" ? ("link" as const) : ("file" as const),
      name: a.name,
      url: a.kind === "link" ? a.url : await resolveAttachmentUrl(a.key),
      mimeType: a.mimeType,
      size: a.size,
      createdAt: a.created.getTime(),
      authorId: a.authorId,
    })),
  );
}

/**
 * Connects attachments to the issue: builds the lookup table for
 * `withResolvedAttachments` and enriches the description and every
 * comment with it — a comment's images are files of the same issue. Runs
 * after `mapIssue`, because it needs its `description` (already
 * `toDoc`-validated). A comment written before its attachments were
 * stored by id only still carries an old, expired URL; resolving by id
 * replaces it with a fresh one.
 */
export function withIssueAttachments(
  issue: Issue,
  attachments: IssueAttachment[],
): Issue & { attachments: IssueAttachment[] } {
  const byId: Record<string, ResolvedAttachmentRef> = {};
  for (const a of attachments) {
    if (a.url) {
      byId[a.id] = {
        url: a.url,
        name: a.name,
        mimeType: a.mimeType,
        size: a.size,
      };
    }
  }
  return {
    ...issue,
    description: withResolvedAttachments(issue.description, byId),
    comments: issue.comments.map((comment) => ({
      ...comment,
      body: withResolvedAttachments(comment.body, byId),
    })),
    attachments,
  };
}
