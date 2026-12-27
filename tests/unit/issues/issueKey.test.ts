import { describe, expect, it } from "bun:test";
import { issueKeyWhere, parseIssueKey } from "@/features/issues/data/issue-key";

describe("parseIssueKey() (BARY-324)", () => {
  it("reads a bare number", () => {
    expect(parseIssueKey("12")).toEqual({ key: 12 });
  });

  it("reads a prefix, upper-cased as stored", () => {
    expect(parseIssueKey("orb-12")).toEqual({ key: 12, prefix: "ORB" });
  });

  it("reads a prefix with digits", () => {
    expect(parseIssueKey(" WEB2-12 ")).toEqual({ key: 12, prefix: "WEB2" });
  });

  it("ignores anything else, and numbers past nine digits", () => {
    expect(parseIssueKey("login")).toBeUndefined();
    expect(parseIssueKey("ORB-")).toBeUndefined();
    expect(parseIssueKey("ORB 12")).toBeUndefined();
    expect(parseIssueKey("1234567890")).toBeUndefined();
  });
});

describe("issueKeyWhere()", () => {
  it("narrows to the project with that prefix", () => {
    expect(issueKeyWhere({ key: 12, prefix: "ORB" })).toEqual({
      key: 12,
      project: { prefix: "ORB" },
    });
  });

  it("matches the number in every project without a prefix", () => {
    expect(issueKeyWhere({ key: 12 })).toEqual({ key: 12 });
  });
});
