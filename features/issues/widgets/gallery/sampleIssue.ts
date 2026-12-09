import type { IssueComposerData } from "@/features/issues/types";
import type { StatusCategory } from "@/lib/status-category";
import type { IssueDetail, LinkedIssue } from "@/types";

const DAY = 86_400_000;

/**
 * The open issue, dressed up for the gallery's previews: with sub-issues, a
 * blocker, a history and a due date, so every widget looks filled. Statuses
 * and people are the workspace's own; nothing is fetched or saved.
 */
export function sampleIssue(
  issue: IssueDetail,
  data: IssueComposerData,
  /** Six made-up issue titles. */
  titles: string[],
): IssueDetail {
  const now = Date.now();
  const status = (category: StatusCategory) =>
    (data.statuses.find((s) => s.category === category) ?? data.statuses[0])
      ?.id ?? issue.status;
  const people = [
    data.me.id,
    ...data.members.map(({ id }) => id).filter((id) => id !== data.me.id),
  ];
  const person = (index: number) => people[index % people.length];
  const linked = (index: number, category: StatusCategory): LinkedIssue => ({
    id: `sample-${index}`,
    // Never the open issue's own number.
    key: issue.key + index + 1,
    title: titles[index % titles.length],
    status: status(category),
    project: issue.project,
    assignee: person(index),
    access: issue.access,
  });
  const comment = (index: number) => ({
    id: `sample-comment-${index}`,
    author: person(1),
    time: now,
    updated: null,
    parentId: null,
    body: issue.description,
    reactions: [],
    source: "APP" as const,
  });
  return {
    ...issue,
    status: status("started"),
    assignee: person(0),
    reporter: person(2),
    created: now - 9 * DAY,
    dueDate: now - (now % DAY) + 6 * DAY,
    comments: [comment(0), comment(1)],
    watching: true,
    watchers: [...new Set([person(0), person(2), data.me.id])],
    parent: linked(0, "started"),
    siblings: [linked(1, "completed"), linked(2, "unstarted")],
    children: [
      linked(0, "completed"),
      linked(1, "completed"),
      linked(2, "completed"),
      linked(3, "started"),
      linked(4, "unstarted"),
    ],
    relations: [
      {
        id: "sample-relation",
        type: "BLOCKS",
        direction: "incoming",
        issue: linked(3, "started"),
      },
      {
        id: "sample-blocking",
        type: "BLOCKS",
        direction: "outgoing",
        issue: linked(4, "unstarted"),
      },
      {
        id: "sample-blocking-more",
        type: "BLOCKS",
        direction: "outgoing",
        issue: linked(5, "unstarted"),
      },
    ],
    statusEvents: [
      { status: status("backlog"), at: now - 9 * DAY },
      { status: status("unstarted"), at: now - 5 * DAY },
      { status: status("started"), at: now - 3 * DAY },
    ],
  };
}
