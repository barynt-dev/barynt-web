"use client";

import { useCallback, useRef, useState } from "react";
import {
  HISTORY_MERGE_MS,
  type HistorySteps,
  moveHistoryStep,
  recordHistoryStep,
} from "./history";

interface Steps<T> extends HistorySteps<T> {
  present: T;
}

/**
 * One editable draft with undo and redo. `set` records the value it replaces.
 * `reset` starts a fresh history for the given value.
 */
export function useHistory<T>(initial: T) {
  const [steps, setSteps] = useState<Steps<T>>({
    past: [],
    present: initial,
    future: [],
  });
  const lastAt = useRef(0);

  const set = useCallback((next: T | ((current: T) => T)) => {
    const now = Date.now();
    const merge = now - lastAt.current < HISTORY_MERGE_MS;
    lastAt.current = now;
    setSteps((s) => {
      const present =
        typeof next === "function" ? (next as (c: T) => T)(s.present) : next;
      if (present === s.present) return s;
      return { ...recordHistoryStep(s, s.present, merge), present };
    });
  }, []);

  const reset = useCallback((value: T) => {
    lastAt.current = 0;
    setSteps({ past: [], present: value, future: [] });
  }, []);

  const undo = useCallback(() => {
    lastAt.current = 0;
    setSteps((s) =>
      s.past.length === 0
        ? s
        : {
            ...moveHistoryStep(s, s.present, "undo"),
            present: s.past[s.past.length - 1],
          },
    );
  }, []);

  const redo = useCallback(() => {
    lastAt.current = 0;
    setSteps((s) =>
      s.future.length === 0
        ? s
        : {
            ...moveHistoryStep(s, s.present, "redo"),
            present: s.future[0],
          },
    );
  }, []);

  return {
    value: steps.present,
    set,
    reset,
    undo,
    redo,
    canUndo: steps.past.length > 0,
    canRedo: steps.future.length > 0,
  };
}
