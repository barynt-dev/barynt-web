import { describe, expect, it } from "bun:test";
import { ctrlKeyName } from "@/lib/a11y";
import { formatShortcut } from "@/lib/shortcuts/format";

describe("the Control key's name (BARY-328)", () => {
  it("is Strg in German and Ctrl otherwise", () => {
    expect(ctrlKeyName("de")).toBe("Strg");
    expect(ctrlKeyName("de-AT")).toBe("Strg");
    expect(ctrlKeyName("en")).toBe("Ctrl");
    expect(ctrlKeyName(undefined)).toBe("Ctrl");
  });

  it("goes into a shortcut off the Mac", () => {
    expect(formatShortcut("mod+enter", false, "Ctrl")).toEqual(["Ctrl", "↵"]);
    expect(formatShortcut("mod+enter", false, "Strg")).toEqual(["Strg", "↵"]);
    expect(formatShortcut("mod+enter", true, "Strg")).toEqual(["⌘", "↵"]);
  });
});
