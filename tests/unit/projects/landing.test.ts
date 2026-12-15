import { describe, expect, it } from "bun:test";
import { projectLandingHref } from "@/features/projects/landing";
import { projectStartPath } from "@/lib/nav";

describe("projectLandingHref", () => {
  // BARY-239: marking a start view did nothing while the setting stayed on
  // the board — the marked view comes first now.
  it("opens the marked start view whatever the setting says", () => {
    for (const landing of ["board", "list", "dashboard", "view"] as const)
      expect(projectLandingHref("acme", "web", landing, "triage")).toBe(
        "/acme/project/web/view/triage",
      );
  });

  it("follows the setting without a start view", () => {
    expect(projectLandingHref("acme", "web", "board", null)).toBe(
      "/acme/project/web",
    );
    expect(projectLandingHref("acme", "web", "list", null)).toBe(
      "/acme/project/web/list",
    );
    expect(projectLandingHref("acme", "web", "dashboard", null)).toBe(
      "/acme/project/web/overview",
    );
    // "Start view" without one is the board.
    expect(projectLandingHref("acme", "web", "view", null)).toBe(
      "/acme/project/web",
    );
  });
});

describe("projectStartPath", () => {
  it("leads to the page that resolves the landing", () => {
    expect(projectStartPath("acme", "web")).toBe("/acme/project/web/start");
  });
});
