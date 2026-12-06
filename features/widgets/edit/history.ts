const HISTORY_LIMIT = 50;

/** Typing and slider changes within this interval share one undo step. */
export const HISTORY_MERGE_MS = 600;

export interface HistorySteps<T> {
  past: T[];
  future: T[];
}

export function recordHistoryStep<T>(
  steps: HistorySteps<T>,
  previous: T,
  merge: boolean,
): HistorySteps<T> {
  return {
    past:
      merge && steps.past.length > 0
        ? steps.past
        : [...steps.past, previous].slice(-HISTORY_LIMIT),
    future: [],
  };
}

export function moveHistoryStep<T>(
  steps: HistorySteps<T>,
  current: T,
  direction: "undo" | "redo",
): HistorySteps<T> {
  return direction === "undo"
    ? { past: steps.past.slice(0, -1), future: [current, ...steps.future] }
    : { past: [...steps.past, current], future: steps.future.slice(1) };
}
