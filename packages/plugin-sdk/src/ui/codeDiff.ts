import { el, styled } from "./core";

export interface DiffLine {
  kind: "context" | "added" | "removed" | "note";
  text: string;
  oldLine?: number;
  newLine?: number;
}

const HUNK_HEADER = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

export interface DiffHunk {
  heading: string;
  lines: DiffLine[];
}

/** Parses the hunks of a unified text patch, including zero-length ranges. */
export function parseUnifiedDiff(patch: string): DiffHunk[] {
  const hunks: DiffHunk[] = [];
  let current: DiffHunk | undefined;
  let oldLine = 0;
  let newLine = 0;
  for (const line of patch.split(/\r?\n/)) {
    const header = HUNK_HEADER.exec(line);
    if (header) {
      oldLine = Number(header[1]);
      newLine = Number(header[3]);
      current = { heading: line, lines: [] };
      hunks.push(current);
      continue;
    }
    if (!current) continue;
    const text = line.slice(1);
    switch (line[0]) {
      case " ":
        current.lines.push({
          kind: "context",
          text,
          oldLine: oldLine++,
          newLine: newLine++,
        });
        break;
      case "+":
        current.lines.push({ kind: "added", text, newLine: newLine++ });
        break;
      case "-":
        current.lines.push({ kind: "removed", text, oldLine: oldLine++ });
        break;
      case "\\":
        current.lines.push({ kind: "note", text: text.trimStart() });
        break;
    }
  }
  return hunks;
}

function splitRows(
  lines: DiffLine[],
): [DiffLine | undefined, DiffLine | undefined][] {
  const rows: [DiffLine | undefined, DiffLine | undefined][] = [];
  let removed: DiffLine[] = [];
  let added: DiffLine[] = [];
  const flush = () => {
    for (let i = 0; i < Math.max(removed.length, added.length); i++) {
      rows.push([removed[i], added[i]]);
    }
    removed = [];
    added = [];
  };
  for (const line of lines) {
    if (line.kind === "removed") {
      if (added.length) flush();
      removed.push(line);
    } else if (line.kind === "added") {
      added.push(line);
    } else {
      flush();
      rows.push(line.kind === "context" ? [line, line] : [undefined, line]);
    }
  }
  flush();
  return rows;
}

function sourceLines(contents: string): string[] {
  const lines = contents.split(/\r?\n/);
  if (lines.at(-1) === "") lines.pop();
  return lines;
}

/** Numbered text from a single revision, usable with the same viewer as a diff. */
export function codeFileLines(
  contents: string,
  side: "old" | "new",
): DiffHunk[] {
  return [
    {
      heading: "",
      lines: sourceLines(contents).map((text, index) => ({
        kind: "context",
        text,
        ...(side === "old" ? { oldLine: index + 1 } : { newLine: index + 1 }),
      })),
    },
  ];
}

/** Expands a patch with unchanged lines from its exact source revisions.
 *  Returns null for incomplete patches or different source revisions. */
export function alignFileDiff(
  hunks: DiffHunk[],
  before: string,
  after: string,
): DiffHunk[] | null {
  const old = sourceLines(before);
  const next = sourceLines(after);
  const lines: DiffLine[] = [];
  let left = 0;
  let right = 0;
  const context = (oldEnd: number, newEnd: number) => {
    if (
      oldEnd - left !== newEnd - right ||
      oldEnd < left ||
      oldEnd > old.length ||
      newEnd > next.length
    )
      return false;
    while (left < oldEnd) {
      if (old[left] !== next[right]) return false;
      lines.push({
        kind: "context",
        text: old[left],
        oldLine: ++left,
        newLine: ++right,
      });
    }
    return true;
  };
  if (!hunks.length && (!old.length || !next.length)) {
    for (const [index, text] of old.entries())
      lines.push({ kind: "removed", text, oldLine: index + 1 });
    for (const [index, text] of next.entries())
      lines.push({ kind: "added", text, newLine: index + 1 });
    return [{ heading: "", lines }];
  }
  for (const hunk of hunks) {
    const range = HUNK_HEADER.exec(hunk.heading);
    if (!range) return null;
    const oldCount = Number(range[2] ?? 1);
    const newCount = Number(range[4] ?? 1);
    const oldStart = Number(range[1]) - Number(oldCount > 0);
    const newStart = Number(range[3]) - Number(newCount > 0);
    if (!context(oldStart, newStart)) return null;
    for (const line of hunk.lines) {
      if (line.oldLine !== undefined && old[left++] !== line.text) return null;
      if (line.newLine !== undefined && next[right++] !== line.text)
        return null;
      lines.push(line);
    }
    if (left !== oldStart + oldCount || right !== newStart + newCount)
      return null;
  }
  return context(old.length, next.length) ? [{ heading: "", lines }] : null;
}

function changedSpan(text: string, other: string): [number, number] {
  let start = 0;
  let end = text.length;
  let otherEnd = other.length;
  while (start < end && start < otherEnd && text[start] === other[start])
    start++;
  while (
    end > start &&
    otherEnd > start &&
    text[end - 1] === other[otherEnd - 1]
  ) {
    end--;
    otherEnd--;
  }
  return [start, end];
}

function codeText(
  value: string,
  query: string,
  span?: [number, number],
): HTMLElement {
  if (!query && !span) return el("code", "bui-code-diff-text", value);
  const node = el("code", "bui-code-diff-text");
  const hits: number[][] = [];
  if (query) {
    const literal = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    for (const match of value.matchAll(new RegExp(literal, "giu")))
      hits.push([match.index, match.index + match[0].length]);
  }
  const cuts = [
    ...new Set([0, value.length, ...(span ?? []), ...hits.flat()]),
  ].sort((a, b) => a - b);
  let hit = 0;
  for (let i = 1; i < cuts.length; i++) {
    const start = cuts[i - 1];
    const end = cuts[i];
    const part = value.slice(start, end);
    while (hit < hits.length && hits[hit][1] <= start) hit++;
    if (hit < hits.length && hits[hit][0] <= start)
      node.append(el("mark", "bui-code-diff-match", part));
    else if (span && start >= span[0] && end <= span[1])
      node.append(el("strong", "bui-code-diff-inline-change", part));
    else node.append(part);
  }
  return node;
}

/** Displays parsed text changes. Consumers can attach controls and annotations to lines. */
export function codeDiff(options: {
  label: string;
  hunks: DiffHunk[];
  split?: boolean;
  /** Labels and optional paths above the two aligned revisions. */
  sides?: { old: string; new: string; oldDetail?: string; newDetail?: string };
  /** Show only the line-number gutter of this revision. */
  revision?: "old" | "new";
  query?: string;
  lineAction?: (line: DiffLine, side: "old" | "new") => HTMLElement | undefined;
  /** Use the entire diff width for each annotation in a split view. */
  annotationWidth?: "full";
  annotation?: (line: DiffLine, side: "old" | "new") => HTMLElement | undefined;
}): HTMLElement & {
  jumpChange(direction: -1 | 1): void;
  jumpMatch(direction: -1 | 1): void;
} {
  styled();
  const diff = el("div", "bui-code-diff");
  diff.setAttribute("role", "region");
  diff.setAttribute("aria-label", options.label);
  diff.tabIndex = 0;
  const query = options.query?.trim() ?? "";
  const table = el("table", "bui-code-diff-table");
  if (options.split && options.sides) {
    const header = (label: string, detail?: string) =>
      el(
        "th",
        undefined,
        label,
        detail && el("code", "bui-code-diff-version-detail", detail),
      );
    table.append(
      el(
        "thead",
        "bui-code-diff-versions",
        el(
          "tr",
          undefined,
          header(options.sides.old, options.sides.oldDetail),
          header(options.sides.new, options.sides.newDetail),
        ),
      ),
    );
  }
  table.setAttribute("role", "presentation");
  const cell = (
    line: DiffLine | undefined,
    side: "old" | "new",
    unified: boolean,
    paired?: DiffLine,
  ) => {
    if (!line) return el("td", "bui-code-diff-empty");
    const pairedChange =
      paired &&
      paired.kind !== line.kind &&
      paired.kind !== "context" &&
      line.kind !== "context";
    const span = pairedChange ? changedSpan(line.text, paired.text) : undefined;
    const number = (value?: number) =>
      el("span", "bui-code-diff-number", value);
    const marker =
      line.kind === "added" ? "+" : line.kind === "removed" ? "−" : "";
    return el(
      "td",
      `bui-code-diff-${line.kind}`,
      el(
        "div",
        "bui-code-diff-line",
        ...(unified
          ? [number(line.oldLine), number(line.newLine)]
          : [number(side === "old" ? line.oldLine : line.newLine)]),
        el("span", "bui-code-diff-marker", marker),
        codeText(line.text, query, span),
        options.lineAction?.(line, side),
      ),
    );
  };
  for (const hunk of options.hunks) {
    const body = el("tbody");
    const heading = el("td", "bui-code-diff-heading", hunk.heading);
    heading.colSpan = options.split ? 2 : 1;
    if (hunk.heading) body.append(el("tr", undefined, heading));
    let previousWasChange = false;
    for (const [left, right] of options.split
      ? splitRows(hunk.lines)
      : hunk.lines.map((line): [undefined, DiffLine] => [undefined, line])) {
      const rightSide = right?.kind === "removed" ? "old" : "new";
      const lineRow = options.split
        ? el(
            "tr",
            undefined,
            cell(left, "old", false, right),
            cell(right, "new", false, left),
          )
        : el(
            "tr",
            undefined,
            cell(right, options.revision ?? rightSide, !options.revision),
          );
      const change =
        left?.kind === "removed" ||
        right?.kind === "added" ||
        right?.kind === "removed";
      if (change && !previousWasChange) lineRow.dataset.change = "";
      previousWasChange = change;
      body.append(lineRow);
      const leftNote = left && options.annotation?.(left, "old");
      const rightNote = right && options.annotation?.(right, rightSide);
      const contextNote =
        !options.split && right?.kind === "context"
          ? options.annotation?.(right, "old")
          : undefined;
      if (options.split && options.annotationWidth === "full") {
        for (const note of [leftNote, rightNote]) {
          if (!note) continue;
          const cell = el("td", "bui-code-diff-annotation", note);
          cell.colSpan = 2;
          body.append(el("tr", undefined, cell));
        }
      } else if (leftNote || rightNote || contextNote) {
        body.append(
          el(
            "tr",
            undefined,
            options.split && el("td", "bui-code-diff-annotation", leftNote),
            el("td", "bui-code-diff-annotation", rightNote, contextNote),
          ),
        );
      }
    }
    table.append(body);
  }
  diff.append(table);
  const jump = (selector: string, direction: -1 | 1) => {
    const matches = [...table.querySelectorAll<HTMLElement>(selector)];
    if (!matches.length) return;
    const current = matches.findIndex((node) =>
      node.hasAttribute("data-current"),
    );
    const next =
      current < 0
        ? direction > 0
          ? 0
          : matches.length - 1
        : (current + direction + matches.length) % matches.length;
    matches[current]?.removeAttribute("data-current");
    const target = matches[next];
    target.setAttribute("data-current", "");
    const offset =
      target.getBoundingClientRect().top - diff.getBoundingClientRect().top;
    diff.scrollTop += offset - diff.clientHeight / 3;
  };
  return Object.assign(diff, {
    jumpChange: (direction: -1 | 1) => jump("tr[data-change]", direction),
    jumpMatch: (direction: -1 | 1) => jump(".bui-code-diff-match", direction),
  });
}
