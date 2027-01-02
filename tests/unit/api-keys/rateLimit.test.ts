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

describe("checkRateLimit()", () => {
  beforeEach(() => mockEval.mockReset());

  it("counts and sets the window in one Redis operation (BARY-321)", async () => {
    mockEval.mockResolvedValue([1, 60]);
    const { ok, info } = await checkRateLimit("k-1");
    expect(ok).toBe(true);
    expect(info.limit).toBe(120);
    expect(info.remaining).toBe(119);
    expect(mockEval).toHaveBeenCalledTimes(1);
    const [script, keys, key, window] = mockEval.mock.calls[0];
    expect(keys).toBe(1);
    expect(key).toBe("ratelimit:apikey:k-1");
    expect(window).toBe(60);
    // A counter without a TTL (-1) gets the window again.
    expect(script).toContain("if t<0 then redis.call('EXPIRE'");
    expect(mockIncr).not.toHaveBeenCalled();
    expect(mockExpire).not.toHaveBeenCalled();
  });

  it("allows requests up to the limit", async () => {
    mockEval.mockResolvedValue([120, 10]);
    const { ok, info } = await checkRateLimit("k-1");
    expect(ok).toBe(true);
    expect(info.remaining).toBe(0);
  });

  it("rejects once the limit is exceeded", async () => {
    mockEval.mockResolvedValue([121, 10]);
    const { ok, info } = await checkRateLimit("k-1");
    expect(ok).toBe(false);
    expect(info.remaining).toBe(0);
  });

  it("keys the counter per api key id", async () => {
    mockEval.mockResolvedValue([1, 60]);
    await checkRateLimit("k-2");
    expect(mockEval.mock.calls[0][2]).toBe("ratelimit:apikey:k-2");
  });

  it("derives resetAt from the ttl the script returns", async () => {
    mockEval.mockResolvedValue([5, 30]);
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
      .mockResolvedValueOnce([1, 60])
      .mockResolvedValueOnce([4, 60])
      .mockResolvedValue([1, 60]);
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
  it("caps sends to one address per day as well (BARY-353)", async () => {
    mockEval
      .mockReset()
      .mockResolvedValueOnce([1, 60])
      .mockResolvedValueOnce([1, 60])
      .mockResolvedValueOnce([21, 80_000]);
    expect(await allowAuthRequest("send", headers, "bob@example.com")).toBe(
      false,
    );
    const [, , key, window] = mockEval.mock.calls[2];
    expect(key).toContain("ratelimit:auth:send:email-day:");
    expect(window).toBe(86_400);
  });

  it("limits both OAuth endpoints and code checks", async () => {
    mockEval.mockReset().mockResolvedValue([121, 60]);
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
        mockEval.mockResolvedValueOnce([count, 60]);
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
        mockEval
          .mockResolvedValueOnce([1, 60])
          .mockResolvedValueOnce([count, 60]);
        // Within the minute, a send also counts against the day (BARY-353).
        if (action === "send" && count <= limit)
          mockEval.mockResolvedValueOnce([1, 86_400]);
        expect(
          await allowAuthRequest(action, new Headers(), "qa@example.org"),
        ).toBe(count <= limit);
      }
      mockEval.mockResolvedValueOnce([999, 60]);
      expect(
        await allowAuthRequest(action, new Headers(), "qa@example.org"),
      ).toBe(false);
      expect(mockEval).toHaveBeenCalledTimes(action === "send" ? 9 : 7);
    });
  }
});
