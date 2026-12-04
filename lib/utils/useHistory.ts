"use client";

import { useCallback, useRef, useState } from "react";

/** How many steps back stay reachable. */
const LIMIT = 50;
/** Changes closer together than this are one step: typing a title, dragging
 *  a slider — not one step per keystroke. */
const MERGE_MS = 600;

interface Steps<T> {
  past: T[];
  present: T;
  future: T[];
}

/**
 * A value with undo and redo — the edit mode of the dashboard and the issue.
 * `set` records the step it replaces; `reset` starts over (entering or
 * leaving edit mode).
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
    const merge = now - lastAt.current < MERGE_MS;
    lastAt.current = now;
    setSteps((s) => {
      const present =
        typeof next === "function" ? (next as (c: T) => T)(s.present) : next;
      if (present === s.present) return s;
      return {
        past:
          merge && s.past.length > 0
            ? s.past
            : [...s.past, s.present].slice(-LIMIT),
        present,
        future: [],
      };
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
            past: s.past.slice(0, -1),
            present: s.past[s.past.length - 1],
            future: [s.present, ...s.future],
          },
    );
  }, []);

  const redo = useCallback(() => {
    lastAt.current = 0;
    setSteps((s) =>
      s.future.length === 0
        ? s
        : {
            past: [...s.past, s.present],
            present: s.future[0],
            future: s.future.slice(1),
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
    /** The state an undo would land on. */
    previous: steps.past[steps.past.length - 1] as T | undefined,
    /** The state a redo would land on. */
    next: steps.future[0] as T | undefined,
  };
}
