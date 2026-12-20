import { beforeEach, describe, expect, it, mock } from "bun:test";

// ── Mocks ─────────────────────────────────────────────────────────────────────

const mockEval = mock();
const mockIncr = mock();
const mockExpire = mock();
const mockTtl = mock();

mock.module("@/lib/redis", () => ({
  redisClient: {
    eval: mockEval,
    incr: mockIncr,
    expire: mockExpire,
    ttl: mockTtl,
  },
}));

import { allowAuthRequest, checkRateLimit } from "@/lib/api/rateLimit";

function reset() {
  mockIncr.mockReset();
  mockExpire.mockReset();
  mockTtl.mockReset();
  mockExpire.mockResolvedValue(1);
  mockTtl.mockResolvedValue(60);
}

describe("checkRateLimit()", () => {
  beforeEach(reset);

  it("allows the first request and sets the window", async () => {
    mockIncr.mockResolvedValue(1);
    const { ok, info } = await checkRateLimit("k-1");
    expect(ok).toBe(true);
    expect(info.limit).toBe(120);
    expect(info.remaining).toBe(119);
    expect(mockExpire).toHaveBeenCalledWith("ratelimit:apikey:k-1", 60);
  });

  it("does not reset the window on subsequent requests", async () => {
    mockIncr.mockResolvedValue(2);
    await checkRateLimit("k-1");
    expect(mockExpire).not.toHaveBeenCalled();
  });

  it("allows requests up to the limit", async () => {
    mockIncr.mockResolvedValue(120);
    const { ok, info } = await checkRateLimit("k-1");
    expect(ok).toBe(true);
    expect(info.remaining).toBe(0);
  });

  it("rejects once the limit is exceeded", async () => {
    mockIncr.mockResolvedValue(121);
    const { ok, info } = await checkRateLimit("k-1");
    expect(ok).toBe(false);
    expect(info.remaining).toBe(0);
  });

  it("keys the counter per api key id", async () => {
    mockIncr.mockResolvedValue(1);
    await checkRateLimit("k-2");
    expect(mockIncr).toHaveBeenCalledWith("ratelimit:apikey:k-2");
  });

  it("derives resetAt from the current ttl", async () => {
    mockIncr.mockResolvedValue(5);
    mockTtl.mockResolvedValue(30);
    const before = Date.now();
    const { info } = await checkRateLimit("k-1");
    expect(info.resetAt).toBeGreaterThanOrEqual(before + 30_000);
    expect(info.resetAt).toBeLessThanOrEqual(Date.now() + 30_000);
  });
});

describe("authentication budgets", () => {
  const headers = new Headers({ "x-forwarded-for": "192.0.2.1, 192.0.2.2" });
  it("counts normalized addresses independently of IPs without storing emails", async () => {
    mockEval
      .mockReset()
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(4)
      .mockResolvedValue(1);
    expect(await allowAuthRequest("send", headers, "Alice@Example.com")).toBe(
      false,
    );
    expect(
      await allowAuthRequest("send", new Headers(), "alice@example.com"),
    ).toBe(true);
    expect(mockEval.mock.calls[0][2]).toBe("ratelimit:auth:send:ip:192.0.2.2");
    expect(mockEval.mock.calls[1][2]).toBe(mockEval.mock.calls[3][2]);
    expect(mockEval.mock.calls[1][2]).not.toContain("@");
  });
  it("limits both OAuth endpoints and code checks", async () => {
    mockEval.mockReset().mockResolvedValue(121);
    for (const action of ["register", "token", "verify"] as const) {
      expect(await allowAuthRequest(action, headers)).toBe(false);
    }
  });
});

describe("authentication rate-limit boundaries", () => {
  for (const [action, limit] of [
    ["send", 10],
    ["verify", 30],
    ["register", 10],
    ["token", 120],
  ] as const) {
    it(`allows exactly ${limit} ${action} requests per IP per minute`, async () => {
      const headers = new Headers({ "x-forwarded-for": "2001:db8::1" });
      mockEval.mockReset();
      for (const count of [limit - 1, limit, limit + 1]) {
        mockEval.mockResolvedValueOnce(count);
        expect(await allowAuthRequest(action, headers)).toBe(count <= limit);
      }
      expect(mockEval.mock.calls[0].slice(1)).toEqual([
        1,
        `ratelimit:auth:${action}:ip:2001:db8::1`,
        60,
      ]);
    });
  }

  for (const [action, limit] of [
    ["send", 3],
    ["verify", 10],
  ] as const) {
    it(`enforces the independent ${action} address budget`, async () => {
      mockEval.mockReset();
      for (const count of [limit - 1, limit, limit + 1]) {
        mockEval.mockResolvedValueOnce(1).mockResolvedValueOnce(count);
        expect(
          await allowAuthRequest(action, new Headers(), "qa@example.org"),
        ).toBe(count <= limit);
      }
      mockEval.mockResolvedValueOnce(999);
      expect(
        await allowAuthRequest(action, new Headers(), "qa@example.org"),
      ).toBe(false);
      expect(mockEval).toHaveBeenCalledTimes(7);
    });
  }
});
