import { describe, expect, it } from "bun:test";
import { releaseKind } from "@/features/releases/kind";

describe("releaseKind", () => {
  it("reads the kind from the version number", () => {
    expect(releaseKind("2.0.0")).toBe("major");
    expect(releaseKind("1.1.0")).toBe("minor");
    expect(releaseKind("1.1.2")).toBe("patch");
  });

  it("counts 1.0.0 as a big update", () => {
    expect(releaseKind("1.0.0")).toBe("major");
  });

  it("keeps 1.0.1 and 1.0.2 as feature updates", () => {
    expect(releaseKind("1.0.1")).toBe("minor");
    expect(releaseKind("1.0.2")).toBe("minor");
  });
});
