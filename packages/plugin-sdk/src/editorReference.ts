import type { EditorReferenceRange } from "./types";

/** A blank field links the whole file. A malformed or reversed range is invalid. */
export function parseEditorReferenceRange(
  text: string,
): EditorReferenceRange | undefined | null {
  const input = text.trim();
  if (!input) return undefined;
  const match = /^(\d+)\s*(?:[-–]\s*(\d+))?$/.exec(input);
  if (!match) return null;
  const from = Number(match[1]);
  const to = Number(match[2] ?? match[1]);
  if (
    !Number.isSafeInteger(from) ||
    !Number.isSafeInteger(to) ||
    from < 1 ||
    to < from
  )
    return null;
  return { from, to };
}
