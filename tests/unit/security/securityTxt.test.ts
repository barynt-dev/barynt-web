// lib/security-txt: the body of /.well-known/security.txt (RFC 9116) and
// how SECURITY_CONTACT turns into a Contact line. Pure, no mocks.
import { describe, expect, it } from "bun:test";
import {
  BARYNT_SECURITY_CONTACT,
  BARYNT_SECURITY_POLICY,
  buildSecurityTxt,
  normalizeSecurityContact,
} from "@/lib/security-txt";

const now = new Date("2026-12-21T15:30:00.000Z");
const canonicalUrl = "https://barynt.example.com/.well-known/security.txt";

describe("buildSecurityTxt()", () => {
  it("lists Barynt's report form, policy, languages and canonical URL", () => {
    const txt = buildSecurityTxt({ now, canonicalUrl });
    expect(txt.split("\n")).toEqual([
      `Contact: ${BARYNT_SECURITY_CONTACT}`,
      "Expires: 2027-06-19T00:00:00Z",
      `Policy: ${BARYNT_SECURITY_POLICY}`,
      "Preferred-Languages: en, de",
      `Canonical: ${canonicalUrl}`,
      "",
    ]);
  });

  it("expires within a year, at a whole day", () => {
    const txt = buildSecurityTxt({ now, canonicalUrl });
    const expires = new Date(/Expires: (\S+)/.exec(txt)?.[1] ?? "");
    const days = (expires.getTime() - now.getTime()) / 86_400_000;
    expect(days).toBeGreaterThan(0);
    expect(days).toBeLessThan(365);
    expect(expires.getUTCHours()).toBe(0);
  });

  it("puts the operator's contact first", () => {
    const txt = buildSecurityTxt({
      now,
      canonicalUrl,
      operatorContact: "security@example.com",
    });
    const contacts = txt.split("\n").filter((l) => l.startsWith("Contact:"));
    expect(contacts).toEqual([
      "Contact: mailto:security@example.com",
      `Contact: ${BARYNT_SECURITY_CONTACT}`,
    ]);
  });

  it("drops an operator contact that isn't a valid URI", () => {
    const txt = buildSecurityTxt({
      now,
      canonicalUrl,
      operatorContact: "http://insecure.example.com",
    });
    expect(txt).not.toContain("insecure");
    expect(txt.match(/^Contact:/gm)).toHaveLength(1);
  });
});

describe("Canonical", () => {
  it("is left out when the app's address isn't https", () => {
    for (const url of [
      "http://localhost:3000/.well-known/security.txt",
      "http://barynt.example.com/.well-known/security.txt",
    ]) {
      const txt = buildSecurityTxt({ now, canonicalUrl: url });
      expect(txt).not.toContain("Canonical:");
      expect(txt).toContain(`Contact: ${BARYNT_SECURITY_CONTACT}`);
    }
  });
});

describe("normalizeSecurityContact()", () => {
  it("keeps https, mailto and tel URIs", () => {
    expect(normalizeSecurityContact("https://example.com/security")).toBe(
      "https://example.com/security",
    );
    expect(normalizeSecurityContact("mailto:a@b.de")).toBe("mailto:a@b.de");
    expect(normalizeSecurityContact("tel:+49301234")).toBe("tel:+49301234");
  });

  it("turns a bare address into mailto", () => {
    expect(normalizeSecurityContact("  sec@example.org ")).toBe(
      "mailto:sec@example.org",
    );
  });

  it("returns null for empty, http or garbage values", () => {
    expect(normalizeSecurityContact(undefined)).toBeNull();
    expect(normalizeSecurityContact("   ")).toBeNull();
    expect(normalizeSecurityContact("http://example.com")).toBeNull();
    expect(normalizeSecurityContact("not a contact")).toBeNull();
    expect(normalizeSecurityContact("Contact: x\nEvil: y")).toBeNull();
  });

  it("rejects malformed https, mailto and tel URIs", () => {
    expect(normalizeSecurityContact("https://[")).toBeNull();
    expect(normalizeSecurityContact("https://")).toBeNull();
    expect(normalizeSecurityContact("mailto:bad")).toBeNull();
    expect(normalizeSecurityContact("tel:abc")).toBeNull();
    expect(normalizeSecurityContact("https://a.example/x\ny")).toBeNull();
    expect(normalizeSecurityContact("ftp://example.com")).toBeNull();
  });
});
