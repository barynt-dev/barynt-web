import { parseVersion } from "@/scripts/release/notes";

/** What a release was: a big update, new features, or fixes and small
 *  improvements. */
export type ReleaseKind = "major" | "minor" | "patch";

/**
 * Releases from before the scheme below was settled: 1.0.1 and 1.0.2 brought
 * new features under a patch number. Only add to this for the past; new
 * releases follow the number.
 */
const EXCEPTIONS: Readonly<Record<string, ReleaseKind>> = {
  "1.0.1": "minor",
  "1.0.2": "minor",
};

/**
 * The kind of `version`, read from its number: `x.0.0` is a big update,
 * `x.y.0` brings new features, `x.y.z` fixes and small improvements.
 */
export function releaseKind(version: string): ReleaseKind {
  const exception = EXCEPTIONS[version];
  if (exception) return exception;
  const parsed = parseVersion(version);
  if (!parsed) return "patch";
  const [, minor, patch] = parsed;
  if (patch > 0) return "patch";
  return minor > 0 ? "minor" : "major";
}
