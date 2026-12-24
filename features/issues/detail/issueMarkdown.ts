import type { IssueComposerData } from "@/features/issues/types";
import {
  type IssueLayout,
  issueBaseField,
} from "@/features/issues/widgets/model/issue-layout";
import { toMarkdown } from "@/lib/richtext/toMarkdown";
import { isClosedCategory } from "@/lib/status-category";
import type { IssueDetail, SearchableIssue } from "@/types";

/** The words the export needs, in the reader's language. */
export interface IssueMarkdownWords {
  /** Field names: status, priority, type, assignee, labels, dueDate,
   *  storyPoints, estimateHours, project, creator, created, updated,
   *  description, parent, subIssues, relations, attachments, comments. */
  field: (key: string) => string;
  relation: (type: string, direction: "outgoing" | "incoming") => string;
  date: (ms: number) => string;
  /** The due date's day (stored as midnight UTC); `date` if left out. */
  dueDate?: (ms: number) => string;
  archived: string;
}

type Data = Pick<
  IssueComposerData,
  "projects" | "members" | "labels" | "statuses" | "priorities" | "issueTypes"
>;

/** The widgets in the order a reader meets them: the main column, then
 *  the side column. Without a layout, a sensible standard order. */
function order(layout: IssueLayout | null | undefined): string[] {
  const fields = layout
    ? [
        ...layout.fields.filter((f) => f.region === "main"),
        ...layout.fields.filter((f) => f.region !== "main"),
      ].map((f) => issueBaseField(f.field))
    : [
        "title",
        "description",
        "parent",
        "subIssues",
        "relations",
        "attachments",
        "status",
        "priority",
        "type",
        "assignee",
        "labels",
        "dueDate",
        "storyPoints",
        "estimateHours",
        "comments",
      ];
  return [...new Set(fields)];
}

const PROPERTIES = new Set([
  "type",
  "status",
  "priority",
  "assignee",
  "dueDate",
  "storyPoints",
  "estimateHours",
  "labels",
  "project",
  "creator",
  "created",
  "updated",
]);

/**
 * The issue as Markdown, built along its widgets ("Copy as Markdown" in the
 * More menu): the title as heading, the properties as a list where the
 * first of them stands, then each content widget as a section — in the
 * layout's order. Pure, so it is testable on its own.
 */
export function issueToMarkdown(
  issue: IssueDetail,
  data: Data,
  layout: IssueLayout | null | undefined,
  words: IssueMarkdownWords,
): string {
  const project = data.projects.find((p) => p.id === issue.project);
  const refOf = (i: Pick<SearchableIssue, "key" | "project">) => {
    const prefix = data.projects.find((p) => p.id === i.project)?.prefix;
    return prefix ? `${prefix}-${i.key}` : String(i.key);
  };
  const person = (id: string | null) => {
    const m = id && data.members.find((u) => u.id === id);
    return m ? `${m.firstName} ${m.lastName}`.trim() : "";
  };
  const handle = (id: string) => data.members.find((u) => u.id === id)?.handle;
  const statusName = (id: string) =>
    data.statuses.find((s) => s.id === id)?.name ?? id;

  const property = (key: string): string | null => {
    switch (key) {
      case "status":
        return statusName(issue.status);
      case "priority":
        return (
          data.priorities.find((p) => p.id === issue.priority)?.name ?? null
        );
      case "type":
        return data.issueTypes.find((x) => x.id === issue.type)?.name ?? null;
      case "assignee":
        return person(issue.assignee) || null;
      case "labels":
        return (
          issue.labels
            .map((id) => data.labels.find((l) => l.id === id)?.name)
            .filter(Boolean)
            .join(", ") || null
        );
      case "dueDate":
        return issue.dueDate
          ? (words.dueDate ?? words.date)(issue.dueDate)
          : null;
      case "storyPoints":
        return issue.storyPoints != null ? String(issue.storyPoints) : null;
      case "estimateHours":
        return issue.estimateHours != null ? `${issue.estimateHours} h` : null;
      case "project":
        return project?.name ?? null;
      case "creator":
        return person(issue.reporter) || null;
      case "created":
        return words.date(issue.created);
      case "updated":
        return words.date(issue.updated);
      default:
        return null;
    }
  };

  const fields = order(layout);
  const parts: string[] = [`# ${refOf(issue)} ${issue.title}`];
  if (issue.archivedAt) parts.push(`> ${words.archived}`);

  const props = fields.filter((f) => PROPERTIES.has(f));
  let propsDone = false;
  const section = (title: string, body: string) =>
    body.trim() && parts.push(`## ${title}\n\n${body.trim()}`);

  for (const field of fields) {
    if (PROPERTIES.has(field)) {
      if (propsDone) continue;
      propsDone = true;
      const lines = props.flatMap((key) => {
        const value = property(key);
        return value ? [`- **${words.field(key)}:** ${value}`] : [];
      });
      if (lines.length) parts.push(lines.join("\n"));
      continue;
    }
    switch (field) {
      case "description":
        section(
          words.field("description"),
          toMarkdown(issue.description, { mentionHandle: handle }),
        );
        break;
      case "parent":
        if (issue.parent)
          parts.push(
            `**${words.field("parent")}:** ${refOf(issue.parent)} ${issue.parent.title}`,
          );
        break;
      case "subIssues":
        section(
          words.field("subIssues"),
          issue.children
            .map((child) => {
              const status = data.statuses.find((s) => s.id === child.status);
              const done = isClosedCategory(status?.category) ? "x" : " ";
              return `- [${done}] ${refOf(child)} ${child.title}`;
            })
            .join("\n"),
        );
        break;
      case "relations":
        section(
          words.field("relations"),
          issue.relations
            .map(
              (r) =>
                `- ${words.relation(r.type, r.direction)}: ${refOf(r.issue)} ${r.issue.title}`,
            )
            .join("\n"),
        );
        break;
      case "attachments":
        section(
          words.field("attachments"),
          issue.attachments
            .map((a) => (a.url ? `- [${a.name}](${a.url})` : `- ${a.name}`))
            .join("\n"),
        );
        break;
      case "comments":
        section(
          words.field("comments"),
          issue.comments
            .map(
              (c) =>
                `**${person(c.author)}** · ${words.date(c.time)}\n\n${toMarkdown(c.body, { mentionHandle: handle })}`,
            )
            .join("\n\n---\n\n"),
        );
        break;
    }
  }
  return `${parts.join("\n\n")}\n`;
}
