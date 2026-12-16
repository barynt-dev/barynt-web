import { describe, expect, it, spyOn } from "bun:test";
import https from "node:https";
import { widgetsSchema } from "@/features/dashboard/widgets/widgets";
import {
  allowsFraming,
  framePolicy,
  isPublicAddress,
} from "@/lib/net/embed-check";
import { normalizeEmbedUrl } from "@/lib/richtext/link";

const ORIGIN = "https://app.barynt.io";

describe("whether a page may be framed (BARY-183)", () => {
  it("allows a page without any refusal", () => {
    expect(allowsFraming({}, ORIGIN)).toBe(true);
  });

  it("follows X-Frame-Options", () => {
    expect(allowsFraming({ xFrameOptions: "DENY" }, ORIGIN)).toBe(false);
    expect(allowsFraming({ xFrameOptions: "sameorigin" }, ORIGIN)).toBe(false);
  });

  it("reads frame-ancestors, which wins over X-Frame-Options", () => {
    expect(
      allowsFraming(
        { csp: "default-src 'self'; frame-ancestors 'none'" },
        ORIGIN,
      ),
    ).toBe(false);
    expect(allowsFraming({ csp: "frame-ancestors 'self'" }, ORIGIN)).toBe(
      false,
    );
    expect(allowsFraming({ csp: "frame-ancestors *" }, ORIGIN)).toBe(true);
    expect(
      allowsFraming(
        { csp: "frame-ancestors https://*.barynt.io", xFrameOptions: "DENY" },
        ORIGIN,
      ),
    ).toBe(true);
    expect(
      allowsFraming({ csp: "frame-ancestors https://other.example" }, ORIGIN),
    ).toBe(false);
    expect(allowsFraming({ csp: "frame-ancestors https:" }, ORIGIN)).toBe(true);
  });
});

describe("only public addresses are fetched (SSRF)", () => {
  it("refuses private, loopback, link-local and mapped ones", () => {
    for (const ip of [
      "127.0.0.1",
      "10.1.2.3",
      "172.20.0.1",
      "192.168.1.10",
      "169.254.169.254",
      "100.64.0.1",
      "0.0.0.0",
      "::1",
      "fe80::1",
      "fd00::1",
      "::ffff:127.0.0.1",
      "not-an-ip",
    ])
      expect(isPublicAddress(ip)).toBe(false);
  });

  it("refuses private IPv4 addresses hidden in IPv6 ones, and reserved ranges", () => {
    for (const ip of [
      "::ffff:7f00:1", // mapped, hex form → 127.0.0.1
      "::127.0.0.1", // compatible
      "2002:c0a8:101::1", // 6to4 → 192.168.1.1
      "2002:7f00:1::1", // 6to4 → 127.0.0.1
      "64:ff9b::a00:1", // NAT64 → 10.0.0.1
      "198.51.100.7", // documentation
      "203.0.113.9", // documentation
      "192.0.2.1", // documentation
      "240.0.0.1", // reserved
    ])
      expect(isPublicAddress(ip)).toBe(false);
  });

  it("lets public ones through", () => {
    for (const ip of [
      "93.184.216.34",
      "1.1.1.1",
      "2606:4700:4700::1111",
      "64:ff9b::808:808", // NAT64 → 8.8.8.8
    ])
      expect(isPublicAddress(ip)).toBe(true);
  });

  it("doesn't fetch another port, credentials or a private IP at all", async () => {
    const request = spyOn(https, "request");
    try {
      for (const url of [
        "https://example.com:8443/dash",
        "https://user:secret@example.com/dash",
        "https://127.0.0.1/dash",
        "https://[::ffff:7f00:1]/dash",
        "https://[2002:c0a8:101::1]/dash",
        "http://example.com/dash",
      ])
        expect(await framePolicy(url, ORIGIN)).toBe("unknown");
      expect(request).not.toHaveBeenCalled();
    } finally {
      request.mockRestore();
    }
  });
});

describe("LINK_PREVIEW=false (BARY-245)", () => {
  it("makes no request at all and lets the widget try", async () => {
    const request = spyOn(https, "request");
    process.env.LINK_PREVIEW = "false";
    try {
      expect(await framePolicy("https://example.com/off", ORIGIN)).toBe(
        "unknown",
      );
      expect(request).not.toHaveBeenCalled();
    } finally {
      delete process.env.LINK_PREVIEW;
      request.mockRestore();
    }
  });
});

describe("an embed's address", () => {
  it("is https only", () => {
    expect(normalizeEmbedUrl("grafana.example.com/d/x")).toBe(
      "https://grafana.example.com/d/x",
    );
    expect(normalizeEmbedUrl("http://example.com")).toBeNull();
  });

  it("turns a YouTube video's page into its embed address", () => {
    const embed = "https://www.youtube.com/embed/dQw4w9WgXcQ";
    expect(
      normalizeEmbedUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ"),
    ).toBe(embed);
    expect(normalizeEmbedUrl("youtu.be/dQw4w9WgXcQ")).toBe(embed);
    expect(normalizeEmbedUrl("https://youtube.com/shorts/dQw4w9WgXcQ")).toBe(
      embed,
    );
    expect(normalizeEmbedUrl(embed)).toBe(embed);
    expect(normalizeEmbedUrl("javascript:alert(1)")).toBeNull();
  });

  it("is checked when saved", () => {
    const embed = (url: string) => [
      { id: "w1", type: "embed", size: "L", config: { url } },
    ];
    expect(widgetsSchema.safeParse(embed("https://example.com/")).success).toBe(
      true,
    );
    expect(widgetsSchema.safeParse(embed("http://example.com/")).success).toBe(
      false,
    );
  });
});
