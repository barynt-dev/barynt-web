import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";

// The image's migration set (/opt/migrate) is installed from its own
// docker/migrate/package.json and bun.lock, not the app's. A security pin
// in the root `overrides` doesn't reach it on its own: cross-spawn 7.1.1
// was pinned in the root only, and the image scan still found 7.0.6 there.

const ROOT = process.cwd();
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

const root = JSON.parse(read("package.json")) as {
  overrides: Record<string, string>;
};
const migrate = JSON.parse(read("docker/migrate/package.json")) as {
  overrides: Record<string, string>;
};
const lock = read("docker/migrate/bun.lock");

/** The versions bun.lock resolves `name` to (`"name": ["name@1.2.3", …`). */
function lockedVersions(name: string): string[] {
  const escaped = name.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  const pattern = new RegExp(`"${escaped}": \\["${escaped}@([^"]+)"`, "g");
  return [...lock.matchAll(pattern)].map((m) => m[1]);
}

describe("docker/migrate keeps the root's security pins", () => {
  test("every override of the migration set matches the root's", () => {
    for (const [name, version] of Object.entries(migrate.overrides)) {
      expect({ name, version }).toEqual({
        name,
        version: root.overrides[name],
      });
    }
  });

  test("a package the migration set installs carries the root's pin", () => {
    const installed = Object.keys(root.overrides).filter(
      (name) => lockedVersions(name).length > 0,
    );
    expect(installed).toContain("cross-spawn");
    for (const name of installed) {
      expect({ name, pinned: migrate.overrides[name] }).toEqual({
        name,
        pinned: root.overrides[name],
      });
    }
  });

  test("its bun.lock resolves each pinned package to the pinned version", () => {
    for (const [name, version] of Object.entries(migrate.overrides)) {
      for (const locked of lockedVersions(name)) {
        expect({ name, locked }).toEqual({ name, locked: version });
      }
    }
  });
});
