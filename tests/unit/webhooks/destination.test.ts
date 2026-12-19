import { describe, expect, it } from "bun:test";

// Where webhooks may send (BARY-250, SSRF). Runs next to
// `deliver.test.ts`; no mocks — nothing here touches the network beyond
// resolving `localhost`.

import { isPrivateAddress } from "@/lib/public-fetch";
import {
  allowedDestination,
  literalPrivateHost,
  PrivateAddressError,
  postToPublicAddress,
} from "@/lib/webhooks/destination";

// The address check itself is the link previews' (`lib/public-fetch.ts`);
// these pin the cases that matter for webhooks.
describe("isPrivateAddress()", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "172.20.0.1",
    "192.168.1.10",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "224.0.0.1",
    "::1",
    "::",
    "fd00::1",
    "fe80::1",
    "::ffff:127.0.0.1",
    "::ffff:7f00:1",
    "::ffff:a9fe:a9fe",
    "64:ff9b::a00:1",
    "not-an-ip",
  ])("refuses %s", (address) => {
    expect(isPrivateAddress(address)).toBe(true);
  });

  it.each(["1.1.1.1", "8.8.8.8", "172.32.0.1", "2606:4700:4700::1111"])(
    "allows %s",
    (address) => {
      expect(isPrivateAddress(address)).toBe(false);
    },
  );
});

describe("literalPrivateHost()", () => {
  it.each([
    "http://localhost:5432/",
    "http://api.localhost/",
    "http://127.0.0.1/",
    "http://[::1]:8080/",
    "http://169.254.169.254/latest/meta-data",
  ])("catches %s", (url) => {
    expect(literalPrivateHost(new URL(url))).not.toBeNull();
  });

  it("leaves names and public addresses to the delivery check", () => {
    expect(literalPrivateHost(new URL("https://hooks.example.com/x"))).toBe(
      null,
    );
    expect(literalPrivateHost(new URL("https://1.1.1.1/x"))).toBe(null);
  });
});

describe("postToPublicAddress()", () => {
  it("refuses a literal private address without connecting", async () => {
    await expect(
      postToPublicAddress("https://127.0.0.1:1/", "{}", {}, 1000),
    ).rejects.toBeInstanceOf(PrivateAddressError);
    await expect(
      postToPublicAddress("https://[::ffff:7f00:1]:1/", "{}", {}, 1000),
    ).rejects.toBeInstanceOf(PrivateAddressError);
  });

  it("never posts over HTTP", async () => {
    await expect(
      postToPublicAddress("http://1.1.1.1/", "{}", {}, 1000),
    ).rejects.toThrow("Invalid webhook URL");
  });
  it("limits an internal exception to the configured HTTPS origin", async () => {
    process.env.WEBHOOK_ALLOWED_ORIGINS = "https://localhost:5678";
    try {
      expect(
        await allowedDestination(new URL("https://localhost:5678/hook")),
      ).toBe(true);
      for (const url of [
        "https://localhost:5679",
        "https://sub.localhost:5678",
        "http://localhost:5678",
      ])
        expect(await allowedDestination(new URL(url))).toBe(false);
    } finally {
      delete process.env.WEBHOOK_ALLOWED_ORIGINS;
    }
  });
  it("refuses a local name", async () => {
    const error = await postToPublicAddress(
      "https://localhost:1/",
      "{}",
      {},
      1000,
    ).catch((e) => e);
    expect(error.message).toContain("EPRIVATE");
  });
});
