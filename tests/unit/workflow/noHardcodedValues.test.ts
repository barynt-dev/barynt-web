import { describe, expect, it } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

// BARY-281: statuses, priorities and issue types belong to each workspace,
// which can rename, add and remove them. Code decides by a value's category,
// position or flags (`lib/workflow-values.ts`), never by a default key or
// level. This test fails when one of those comes back into the app code.

const ROOT = join(import.meta.dir, "../../..");
const DIRS = ["app", "components", "features", "lib"];

/** Files that may spell out the defaults: the defaults themselves, generated
 *  code, sample data for previews, and the API docs' examples. */
const ALLOWED = [
  "lib/workspace-defaults.ts",
  "lib/generated/",
  "lib/icons/bundle.generated.ts",
  "features/dashboard/widgets/gallery/sampleData.ts",
  "features/issues/widgets/gallery/sampleIssue.ts",
  "features/mail-templates/preview.ts",
  "features/account/components/AccountApiKeys/",
  // The geometric glyphs drawn for the five default types are only their
  // look; any other type falls back to a generic one.
  "features/issues/fields/IssueIcons/IssueIcons.tsx",
];

const STATUS = "(backlog|todo|in_progress|in_review|done|canceled)";
const TYPE = "(feature|bug|improvement|task|chore)";
const PRIORITY = "(none|low|medium|high|urgent)";

const PATTERNS: [string, RegExp][] = [
  [
    "a status compared to a default key",
    new RegExp(`(status|\\.id|Status)\\s*(===|!==|==|!=)\\s*"${STATUS}"`),
  ],
  [
    "a status set to a default key",
    new RegExp(`(status|initialStatus)\\s*(:|\\?\\?|=)\\s*"${STATUS}"`),
  ],
  ["a default status in a filter", new RegExp(`\\["status",\\s*"${STATUS}"`)],
  [
    "a priority compared to a level",
    /priority\s*(>=|<=|>|<)\s*\d|priority\s*(===|!==)\s*[1-9]|priority:\s*\{\s*(gte|gt|lte|lt):\s*\d/,
  ],
  ["a constant holding a default status", new RegExp(`=\\s*"${STATUS}"\\s*;`)],
  [
    "a priority picked by its default key",
    new RegExp(`key\\s*(===|!==)\\s*"${PRIORITY}"`),
  ],
  [
    "an issue type set to a default key",
    new RegExp(`type\\s*(\\?\\?|===|!==|:|=)\\s*"${TYPE}"`),
  ],
];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

describe("no hard-coded workflow values", () => {
  const sources = DIRS.flatMap((dir) => files(join(ROOT, dir)))
    .map((path) => relative(ROOT, path))
    .filter((path) => !ALLOWED.some((allowed) => path.startsWith(allowed)));

  for (const [what, pattern] of PATTERNS)
    it(`has no ${what}`, () => {
      const hits = sources.flatMap((path) =>
        readFileSync(join(ROOT, path), "utf8")
          .split("\n")
          .flatMap((line, i) =>
            pattern.test(line) ? [`${path}:${i + 1}: ${line.trim()}`] : [],
          ),
      );
      expect(hits).toEqual([]);
    });
});
