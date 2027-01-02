// No dependencies: runs in tests as it is.

/** The priority from which an open issue without anyone on it is everyone's
 *  business: the "unassigned" reason of "Needs attention". */
export const UNASSIGNED_FROM = 4;

/**
 * "Concerns me" for "Needs attention" (BARY-346): assigned to me, reported
 * by me, or urgent without anyone on it in a project I'm a member of, so
 * that someone picks it up. As a Prisma condition.
 */
export function relevantWhere(userId: string, memberProjectIds: string[]) {
  return {
    OR: [
      { assigneeId: userId },
      { reporterId: userId },
      ...(memberProjectIds.length
        ? [
            {
              assigneeId: null,
              priority: { gte: UNASSIGNED_FROM },
              projectId: { in: memberProjectIds },
            },
          ]
        : []),
    ],
  };
}

/** The same as a board parameter (one `or` group), so the list behind
 *  "Show more" and the count agree with the widget. */
export function relevantParam(
  priorities: { id: number; key: string }[],
  memberProjectSlugs: string[],
): [string, string] {
  const urgent = priorities
    .filter((p) => p.id >= UNASSIGNED_FROM)
    .sort((a, b) => a.id - b.id)[0];
  const any = ["assignee:@me", "reporter:@me"];
  if (urgent && memberProjectSlugs.length)
    any.push(
      `(priority.gte:${urgent.key}~assignee.empty:1~project:${memberProjectSlugs.join(",")})`,
    );
  return ["or", any.join(";")];
}
