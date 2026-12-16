import { describe, expect, it } from "bun:test";
import {
  deliveryFailed,
  deliveryHealth,
  networkFailure,
  statusExplanation,
} from "@/features/webhooks/delivery";

const at = new Date("2026-12-16T12:00:00Z");

describe("deliveryHealth()", () => {
  it("follows the HTTP classes", () => {
    const of = (status: number | null) =>
      deliveryHealth({ lastDeliveryAt: at, lastDeliveryStatus: status });
    expect(of(204)).toBe("2xx");
    expect(of(301)).toBe("3xx");
    expect(of(401)).toBe("4xx");
    expect(of(502)).toBe("5xx");
    expect(of(null)).toBe("error");
  });

  it("is none for a webhook that never delivered", () => {
    expect(
      deliveryHealth({ lastDeliveryAt: null, lastDeliveryStatus: null }),
    ).toBe("none");
  });

  it("flags refused, failed and unanswered deliveries", () => {
    expect(deliveryFailed("4xx")).toBe(true);
    expect(deliveryFailed("5xx")).toBe(true);
    expect(deliveryFailed("error")).toBe(true);
    expect(deliveryFailed("2xx")).toBe(false);
    expect(deliveryFailed("3xx")).toBe(false);
    expect(deliveryFailed("none")).toBe(false);
  });
});

describe("statusExplanation()", () => {
  it("names a known code, else its class", () => {
    expect(statusExplanation(401)).toBe("c401");
    expect(statusExplanation(418)).toBe("c4xx");
    expect(statusExplanation(299)).toBe("c2xx");
    expect(statusExplanation(599)).toBe("c5xx");
  });
});

describe("networkFailure()", () => {
  it("reads the kind from the stored message", () => {
    expect(networkFailure("fetch failed (ECONNREFUSED)")).toBe("refused");
    expect(networkFailure("fetch failed (ENOTFOUND)")).toBe("dns");
    expect(networkFailure("The operation was aborted due to timeout")).toBe(
      "timeout",
    );
    expect(networkFailure("fetch failed (ECONNRESET)")).toBe("reset");
    expect(
      networkFailure("fetch failed (UNABLE_TO_VERIFY_LEAF_SIGNATURE)"),
    ).toBe("tls");
    expect(networkFailure("fetch failed")).toBe("other");
    expect(networkFailure(null)).toBe("other");
  });
});
