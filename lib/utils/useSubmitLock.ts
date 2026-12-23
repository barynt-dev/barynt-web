"use client";

import { useEffect, useRef } from "react";

/**
 * One submit at a time for a dialog that creates something (BARY-318).
 *
 * `isPending` alone isn't enough: two ⌘/Ctrl+Enter presses — or a held key
 * repeating — land before React has re-rendered with `isPending: true`, and
 * both start a transition. A ref is set at once; it opens again when the
 * transition is over.
 *
 * `acquire()` answers whether this press may go ahead. Call it right before
 * `startTransition`, after any early return, or the lock never opens again.
 */
export function useSubmitLock(isPending: boolean) {
  const locked = useRef(false);
  useEffect(() => {
    if (!isPending) locked.current = false;
  }, [isPending]);
  return {
    acquire() {
      if (locked.current || isPending) return false;
      locked.current = true;
      return true;
    },
  };
}
