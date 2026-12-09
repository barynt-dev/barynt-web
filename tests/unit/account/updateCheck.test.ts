import { afterEach, describe, expect, mock, test } from "bun:test";
import {
  getAvailableUpdate,
  isNewerVersion,
  newestTag,
} from "@/lib/update-check";

describe("isNewerVersion", () => {
  test.each([
    ["0.2.0", "0.1.0", true],
    ["v1.0.0", "0.9.9", true],
    ["0.1.10", "0.1.9", true],
    ["0.1.0", "0.1.0", false],
    ["0.1.0", "0.2.0", false],
    // Pre-releases by semver — a stable install never sees one, because
    // /releases/latest never is one; on the beta channel they count.
    ["1.0.0-rc.1", "0.1.0", true],
    ["1.1.0-beta.1", "1.0.2", true],
    ["1.1.0", "1.1.0-beta.5", true],
    ["1.1.0-beta.5", "1.1.0", false],
    ["1.1.0-beta.10", "1.1.0-beta.9", true],
    ["1.1.0-rc.1", "1.1.0-beta.9", true],
    ["1.0.2", "1.1.0-beta.1", false],
    ["1.1.0-beta.1", "1.1.0-beta.1", false],
    ["nightly", "0.1.0", false],
    ["1.1.0-", "0.1.0", false],
  ])("%s vs %s → %s", (latest, current, expected) => {
    expect(isNewerVersion(latest, current)).toBe(expected);
  });
});

describe("newestTag", () => {
  test("picks the highest version, pre-releases included", () => {
    expect(
      newestTag([
        { tag_name: "v1.0.2" },
        { tag_name: "v1.1.0-beta.10" },
        { tag_name: "v1.1.0-beta.9" },
      ]),
    ).toBe("v1.1.0-beta.10");
  });
  test("a release beats its betas; drafts and garbage are skipped", () => {
    expect(
      newestTag([
        { tag_name: "v1.1.0-beta.3" },
        { tag_name: "v1.1.0" },
        { tag_name: "v2.0.0", draft: true },
        { tag_name: "nightly" },
        {},
      ]),
    ).toBe("v1.1.0");
    expect(newestTag([])).toBeNull();
  });
});

describe("getAvailableUpdate", () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
    delete process.env.UPDATE_CHECK;
    delete process.env.BARYNT_CHANNEL;
  });

  const answer = (body: unknown, ok = true) => {
    globalThis.fetch = mock(async () => ({
      ok,
      json: async () => body,
    })) as unknown as typeof fetch;
  };

  test("returns the release when it is newer", async () => {
    answer({ tag_name: "v99.0.0" });
    expect(await getAvailableUpdate()).toEqual({
      version: "99.0.0",
      url: "https://github.com/barynt-dev/barynt-web/releases/tag/v99.0.0",
    });
  });

  test("nothing to show when up to date, on an error or without a release", async () => {
    answer({ tag_name: "v0.0.1" });
    expect(await getAvailableUpdate()).toBeNull();
    answer({ message: "Not Found" }, false);
    expect(await getAvailableUpdate()).toBeNull();
    globalThis.fetch = mock(async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    expect(await getAvailableUpdate()).toBeNull();
  });

  test("stable asks for the latest release only", async () => {
    answer({ tag_name: "v99.0.0" });
    await getAvailableUpdate();
    expect(
      String(
        (globalThis.fetch as unknown as ReturnType<typeof mock>).mock
          .calls[0][0],
      ),
    ).toEndWith("/releases/latest");
  });

  test("beta takes the newest of all releases, pre-releases included", async () => {
    process.env.BARYNT_CHANNEL = "beta";
    answer([
      { tag_name: "v99.0.0-beta.2", prerelease: true },
      { tag_name: "v98.0.0" },
    ]);
    expect(await getAvailableUpdate()).toEqual({
      version: "99.0.0-beta.2",
      url: "https://github.com/barynt-dev/barynt-web/releases/tag/v99.0.0-beta.2",
    });
    expect(
      String(
        (globalThis.fetch as unknown as ReturnType<typeof mock>).mock
          .calls[0][0],
      ),
    ).toContain("/releases?per_page=");
    answer({ message: "rate limited" });
    expect(await getAvailableUpdate()).toBeNull();
  });

  test("UPDATE_CHECK=false doesn't call out at all", async () => {
    process.env.UPDATE_CHECK = "false";
    answer({ tag_name: "v99.0.0" });
    expect(await getAvailableUpdate()).toBeNull();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });
});
