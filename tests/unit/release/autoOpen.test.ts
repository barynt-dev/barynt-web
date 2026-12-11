import { describe, expect, it } from "bun:test";
import { shouldAutoOpenReleaseNotes } from "@/features/releases/autoOpen";

const versions = ["1.1.2", "1.1.1", "1.1.0", "1.0.2", "1.0.1", "1.0.0"];
const open = (current: string, seen?: string) =>
  shouldAutoOpenReleaseNotes({ versions, current, seen });

describe("shouldAutoOpenReleaseNotes", () => {
  it("opens for an update with news", () => {
    expect(open("1.1.0", "1.0.2")).toBe(true);
  });

  it("stays shut for a bug-fix release", () => {
    expect(open("1.1.1", "1.1.0")).toBe(false);
    expect(open("1.1.2", "1.1.0")).toBe(false);
  });

  it("opens when a skipped release had news", () => {
    expect(open("1.1.2", "1.0.2")).toBe(true);
  });

  it("stays shut once the running version was seen", () => {
    expect(open("1.1.0", "1.1.0")).toBe(false);
  });

  it("judges the running version alone without a record", () => {
    expect(open("1.1.0")).toBe(true);
    expect(open("1.1.2")).toBe(false);
    expect(open("1.1.2", "garbage")).toBe(false);
  });

  it("stays shut for a version without notes", () => {
    expect(open("1.2.0", "1.1.2")).toBe(false);
  });
});
