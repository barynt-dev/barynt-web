import { describe, expect, test } from "bun:test";
import { toHref } from "@/components/ui/layout/RichTextEditor/components/LinkForm/LinkForm";
import { faviconOf, faviconStyle, hostOf } from "@/lib/richtext/link";

/**
 * What a typed address turns into before it lands in the document.
 *
 * Two jobs: fill in the missing scheme — someone setting a link rarely types
 * `https://` along with it — and reject anything that would be dangerous in
 * the browser. Together with `safeUrl` in `RichText`, this is the second line
 * of defense: here it never makes it into the document in the first place,
 * there it's checked again at display time.
 */

describe("toHref", () => {
  test("leaves complete URLs untouched", () => {
    expect(toHref("https://example.com")).toBe("https://example.com");
    expect(toHref("http://example.com/a?b=c")).toBe("http://example.com/a?b=c");
  });

  test("adds the missing scheme", () => {
    expect(toHref("example.com")).toBe("https://example.com");
    expect(toHref("www.example.com/pfad")).toBe("https://www.example.com/pfad");
  });

  test("recognizes an email address", () => {
    expect(toHref("anna@example.com")).toBe("mailto:anna@example.com");
    // With a scheme already present, it stays as is.
    expect(toHref("mailto:anna@example.com")).toBe("mailto:anna@example.com");
  });

  test("lets in-app targets through", () => {
    expect(toHref("/issues/ORB-42")).toBe("/issues/ORB-42");
    expect(toHref("#abschnitt")).toBe("#abschnitt");
  });

  test("rejects dangerous schemes instead of adding one", () => {
    // The core rule: `javascript:` must never become `https://javascript:…`.
    expect(toHref("javascript:alert(1)")).toBeNull();
    expect(toHref("JavaScript:alert(1)")).toBeNull();
    expect(toHref("data:text/html;base64,PHN2Zz4=")).toBeNull();
    expect(toHref("vbscript:msgbox")).toBeNull();
    expect(toHref("file:///etc/passwd")).toBeNull();
  });

  test("returns nothing for empty input", () => {
    expect(toHref("")).toBeNull();
    expect(toHref("   ")).toBeNull();
  });

  test("is not bothered by surrounding whitespace", () => {
    expect(toHref("  example.com  ")).toBe("https://example.com");
  });
});

describe("hostOf / faviconOf", () => {
  test("uses the hostname as the fallback name — without www", () => {
    expect(hostOf("https://www.example.com/a/b")).toBe("example.com");
    expect(hostOf("https://docs.example.com")).toBe("docs.example.com");
  });

  test("fetches the icon through this server, never from the site (BARY-245)", () => {
    // Neither the linked site nor a third-party service gets to see who
    // opened the link: the browser only ever asks this app.
    expect(faviconOf("https://example.com/tief/drin?a=b")).toBe(
      "/api/favicon?host=example.com",
    );
    expect(faviconOf("http://Docs.Example.com/x")).toBe(
      "/api/favicon?host=docs.example.com",
    );
    expect(faviconOf("https://bücher.example/")).toBe(
      "/api/favicon?host=xn--bcher-kva.example",
    );
  });

  test("has no icon for an address with its own port", () => {
    // The server only fetches default ports (lib/public-fetch.ts).
    expect(faviconOf("http://example.com:8080/x")).toBeNull();
  });

  test("returns no icon for URLs without a host", () => {
    expect(faviconOf("mailto:anna@example.com")).toBeNull();
    expect(faviconOf("/issues/ORB-42")).toBeNull();
    expect(faviconOf("#abschnitt")).toBeNull();
    expect(faviconOf("kein-link")).toBeNull();
  });

  test("builds a `style` attribute that can't be used to inject anything", () => {
    const style = faviconStyle("https://example.com");
    expect(style).toBe('--favicon: url("/api/favicon?host=example.com")');
    // Quotes could break out of the attribute — the URL parser doesn't allow
    // them in the host, but they get encoded regardless.
    expect(faviconStyle('https://ex"ample.com')).not.toContain('"ample');
  });
});
