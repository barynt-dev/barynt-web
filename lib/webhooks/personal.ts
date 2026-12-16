import "server-only";
import { db } from "@/lib/db";
import { can } from "@/lib/permissions";
import { mentionedUserIds } from "@/lib/richtext/text";

// ─── Personal webhooks (BARY-266) ────────────────────────────────────────────
//
// A personal webhook belongs to one person and delivers what that person
// sees — checked afresh on every delivery with the same look as a legacy
// workspace webhook (`creatorView`, BARY-249). With `onlyMine` it narrows
// that further to the issues the person is involved in.

/** The issue an event is about, for the "only mine" filter. `people` is a
 *  snapshot for an issue that no longer exists (`issue.deleted`): who it was
 *  assigned to and who created it, since its watch rows are gone with it. */
export interface WebhookIssueRef {
  issueId: string;
  people?: (string | null)[];
}

/**
 * Who an issue concerns: its assignee, whoever hears about it (reporter and
 * watchers, minus whoever opted out — the same rule as the notifications,
 * `IssueWatch`) and whoever was mentioned in it. Being assigned always
 * counts, even when muted: it's the person's own work.
 */
export async function involvedPeople(
  ref: WebhookIssueRef,
): Promise<Set<string>> {
  const issue = await db.issue.findUnique({
    where: { id: ref.issueId },
    select: { assigneeId: true, reporterId: true, description: true },
  });
  if (!issue)
    return new Set(ref.people?.filter((id): id is string => !!id) ?? []);

  const [watches, comments] = await Promise.all([
    db.issueWatch.findMany({
      where: { issueId: ref.issueId },
      select: { userId: true, watching: true },
    }),
    // From the documents themselves, not the "mentioned" notifications:
    // those are missing for whoever turned in-app notices off.
    db.comment.findMany({
      where: { issueId: ref.issueId },
      select: { body: true },
    }),
  ]);
  const muted = new Set(
    watches.filter((w) => !w.watching).map((w) => w.userId),
  );

  const people = new Set<string>();
  if (issue.assigneeId) people.add(issue.assigneeId);
  for (const id of [
    issue.reporterId,
    ...watches.filter((w) => w.watching).map((w) => w.userId),
  ]) {
    if (!muted.has(id)) people.add(id);
  }
  for (const doc of [issue.description, ...comments.map((c) => c.body)])
    for (const id of mentionedUserIds(doc)) people.add(id);
  return people;
}

/** Whether a personal webhook's owner may still have one here: a role that
 *  lost `webhook.personal` stops its webhooks, not just new ones. */
export function ownerMayDeliver(
  ownerId: string,
  workspaceId: string,
): Promise<boolean> {
  return can(ownerId, "webhook.personal", { workspaceId });
}

/**
 * Who an issue concerns, taken before it's deleted — its watches and
 * comments go with it. Only looked up when some personal webhook of the
 * workspace filters `issue.deleted` by "only mine"; otherwise `undefined`.
 */
export async function involvedBeforeDelete(
  workspaceId: string,
  issueId: string,
): Promise<string[] | undefined> {
  // A webhook mustn't stand in the way of deleting an issue.
  try {
    const wanted = await db.webhook.count({
      where: {
        workspaceId,
        ownerId: { not: null },
        onlyMine: true,
        enabled: true,
        suspended: false,
        events: { has: "issue.deleted" },
      },
    });
    if (wanted === 0) return undefined;
    return [...(await involvedPeople({ issueId }))];
  } catch {
    // Fail closed: nobody counts as involved, rather than falling back to
    // people who may have muted the issue.
    return [];
  }
}
