import { compareVersions, parseVersion } from "@/scripts/release/notes";
import { releaseKind } from "./kind";

/**
 * Whether the release notes open on their own: only when this browser has
 * missed a release with news since it last saw the notes. Bug-fix releases
 * alone don't count — they come often, and a window for each would wear the
 * notes out. A browser with no record (`seen` missing or garbled) judges the
 * running version alone.
 */
export function shouldAutoOpenReleaseNotes({
  versions,
  current,
  seen,
}: {
  /** Versions that have release notes. */
  versions: readonly string[];
  current: string;
  /** The version this browser last had open, from the cookie. */
  seen: string | undefined;
}): boolean {
  if (!versions.includes(current) || seen === current) return false;
  const since = seen && parseVersion(seen) ? seen : null;
  const missed = since
    ? versions.filter(
        (v) =>
          compareVersions(v, since) > 0 && compareVersions(v, current) <= 0,
      )
    : [current];
  return missed.some((v) => releaseKind(v) !== "patch");
}
