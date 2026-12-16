import { describe, expect, it, spyOn } from "bun:test";
import https from "node:https";
import { fetchFavicon } from "@/lib/favicon";
import { fetchLinkTitle } from "@/lib/link-title";
import {
  fetchPublic,
  isPlainHost,
  isPrivateAddress,
  linkPreviewEnabled,
  publicLookup,
} from "@/lib/public-fetch";

describe("isPrivateAddress", () => {
  it("flags local and private addresses", () => {
    for (const a of [
      "127.0.0.1",
      "10.1.2.3",
      "172.16.0.1",
      "192.168.1.1",
      "169.254.169.254",
      "0.0.0.0",
      "::1",
      "fd00::1",
      "fe80::1",
      "::ffff:127.0.0.1",
    ]) {
      expect(isPrivateAddress(a)).toBe(true);
    }
  });

  it("finds private IPv4 addresses hidden in IPv6 ones", () => {
    for (const a of [
      "::ffff:7f00:1", // mapped, hex form
      "::ffff:a9fe:a9fe", // mapped metadata address
      "::127.0.0.1", // compatible
      "64:ff9b::a00:1", // NAT64 → 10.0.0.1
      "64:ff9b::192.168.0.1",
      "2002:c0a8:101::1", // 6to4 → 192.168.1.1
      "fec0::1",
      "ff02::1",
      "198.18.0.1",
      "198.51.100.7", // documentation
      "203.0.113.9", // documentation
      "256.1.1.1",
    ]) {
      expect(isPrivateAddress(a)).toBe(true);
    }
    expect(isPrivateAddress("64:ff9b::808:808")).toBe(false); // → 8.8.8.8
    expect(isPrivateAddress("2002:808:808::1")).toBe(false);
  });

  it("lets public addresses through", () => {
    expect(isPrivateAddress("8.8.8.8")).toBe(false);
    expect(isPrivateAddress("172.32.0.1")).toBe(false);
    expect(isPrivateAddress("2606:4700::1111")).toBe(false);
  });
});

describe("publicLookup", () => {
  it("refuses a name that resolves to a local address at connect time", async () => {
    const error = await new Promise((resolve) =>
      publicLookup("localhost", {}, (e) => resolve(e)),
    );
    expect(error).toBeInstanceOf(Error);
  });
});

describe("isPlainHost", () => {
  it("accepts names and refuses addresses and odd input", () => {
    expect(isPlainHost("github.com")).toBe(true);
    expect(isPlainHost("docs.example.co.uk")).toBe(true);
    expect(isPlainHost("localhost")).toBe(false);
    expect(isPlainHost("127.0.0.1")).toBe(false);
    expect(isPlainHost("a.com/../x")).toBe(false);
    expect(isPlainHost("evil.com:8080")).toBe(false);
  });
});

describe("titleOfHtml", () => {
  it("reads og:title before <title>, decodes entities, squeezes space", async () => {
    const { titleOfHtml } = await import("@/lib/link-title");
    expect(titleOfHtml("<head><title> Foo &amp;\n  Bar </title></head>")).toBe(
      "Foo & Bar",
    );
    expect(
      titleOfHtml(
        '<meta property="og:title" content="Social"><title>Plain</title>',
      ),
    ).toBe("Social");
    expect(titleOfHtml("<p>no title</p>")).toBeNull();
  });

  it("keeps only what stands before a spaced dash", async () => {
    const { titleOfHtml } = await import("@/lib/link-title");
    expect(titleOfHtml("<title>GitLab - Speed with control</title>")).toBe(
      "GitLab",
    );
    expect(titleOfHtml("<title>Docs – Guide – Intro</title>")).toBe("Docs");
    // A hyphen inside a word is no separator.
    expect(titleOfHtml("<title>E-Mail Setup</title>")).toBe("E-Mail Setup");
  });
});

describe("LINK_PREVIEW=false (BARY-245)", () => {
  it("is on unless set to the literal false", () => {
    delete process.env.LINK_PREVIEW;
    expect(linkPreviewEnabled()).toBe(true);
    process.env.LINK_PREVIEW = "0";
    expect(linkPreviewEnabled()).toBe(true);
    process.env.LINK_PREVIEW = "false";
    expect(linkPreviewEnabled()).toBe(false);
    delete process.env.LINK_PREVIEW;
  });

  it("fetches neither icon nor title nor anything else", async () => {
    const request = spyOn(https, "request");
    process.env.LINK_PREVIEW = "false";
    try {
      expect(await fetchFavicon("example.com")).toBeNull();
      expect(await fetchLinkTitle("https://example.com/")).toBeNull();
      expect(
        await fetchPublic(new URL("https://example.com/"), {
          accept: "text/html",
          maxBytes: 1024,
          types: /^text\/html$/,
          protocols: ["https:"],
        }),
      ).toBeNull();
      expect(request).not.toHaveBeenCalled();
    } finally {
      delete process.env.LINK_PREVIEW;
      request.mockRestore();
    }
  });
});
