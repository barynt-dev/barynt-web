import { describe, expect, it } from "bun:test";
import {
  cssString,
  DEFAULT_PRINT_OPTIONS,
  parsePrintOptions,
} from "@/features/issues/detail/print/print-options";

describe("parsePrintOptions", () => {
  it("falls back to the default without a stored entry", () => {
    expect(parsePrintOptions(null)).toEqual(DEFAULT_PRINT_OPTIONS);
    expect(parsePrintOptions("not json")).toEqual(DEFAULT_PRINT_OPTIONS);
    expect(parsePrintOptions("42")).toEqual(DEFAULT_PRINT_OPTIONS);
  });

  it("keeps known values and fills in the rest", () => {
    const parsed = parsePrintOptions(
      JSON.stringify({
        sections: { comments: false, activity: "no", unknown: true },
      }),
    );
    expect(parsed.sections).toEqual({
      ...DEFAULT_PRINT_OPTIONS.sections,
      comments: false,
    });
  });
});

describe("cssString", () => {
  it("escapes quotes, backslashes and line breaks", () => {
    expect(cssString('Say "hi" \\ now\nplease')).toBe(
      '"Say \\"hi\\" \\\\ now please"',
    );
  });
});
