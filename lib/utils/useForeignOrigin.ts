"use client";

import { useSyncExternalStore } from "react";

const noop = () => () => {};

/**
 * Whether `url` lives on another origin than the app — what an embed must
 * be. A framed page gets `allow-scripts allow-same-origin`, which only
 * holds as a sandbox while the page is someone else's: on the app's own
 * origin it could reach the session. `false` on the server and during
 * hydration, so nothing is framed before the browser has checked.
 */
export function useForeignOrigin(url: string): boolean {
  return useSyncExternalStore(
    noop,
    () => {
      try {
        return new URL(url).origin !== window.location.origin;
      } catch {
        return false;
      }
    },
    () => false,
  );
}
