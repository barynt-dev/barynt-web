import { el, styled } from "./core";

export interface DiffLine {
  kind: "context" | "added" | "removed" | "note";
  text: string;
  oldLine?: number;
  newLine?: number;
}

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
    const header = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (header) {
      oldLine = Number(header[1]);
      newLine = Number(header[2]);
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

/** Displays parsed text changes. Consumers can attach controls and annotations to lines. */
export function codeDiff(options: {
  label: string;
  hunks: DiffHunk[];
  split?: boolean;
  lineAction?: (line: DiffLine, side: "old" | "new") => HTMLElement | undefined;
  annotation?: (line: DiffLine, side: "old" | "new") => HTMLElement | undefined;
}): HTMLElement {
  styled();
  const diff = el("div", "bui-code-diff");
  diff.setAttribute("role", "region");
  diff.setAttribute("aria-label", options.label);
  diff.tabIndex = 0;
  const table = el("table", "bui-code-diff-table");
  table.setAttribute("role", "presentation");
  const cell = (
    line: DiffLine | undefined,
    side: "old" | "new",
    unified: boolean,
  ) => {
    if (!line) return el("td", "bui-code-diff-empty");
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
        el("code", "bui-code-diff-text", line.text),
        options.lineAction?.(line, side),
      ),
    );
  };
  for (const hunk of options.hunks) {
    const body = el("tbody");
    const heading = el("td", "bui-code-diff-heading", hunk.heading);
    heading.colSpan = options.split ? 2 : 1;
    body.append(el("tr", undefined, heading));
    for (const [left, right] of options.split
      ? splitRows(hunk.lines)
      : hunk.lines.map((line): [undefined, DiffLine] => [undefined, line])) {
      const rightSide = right?.kind === "removed" ? "old" : "new";
      const lineRow = options.split
        ? el(
            "tr",
            undefined,
            cell(left, "old", false),
            cell(right, "new", false),
          )
        : el("tr", undefined, cell(right, rightSide, true));
      body.append(lineRow);
      const leftNote = left && options.annotation?.(left, "old");
      const rightNote = right && options.annotation?.(right, rightSide);
      const contextNote =
        !options.split && right?.kind === "context"
          ? options.annotation?.(right, "old")
          : undefined;
      if (leftNote || rightNote || contextNote) {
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
  return diff;
}
