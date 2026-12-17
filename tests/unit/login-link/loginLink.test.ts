import { beforeEach, describe, expect, it, mock } from "bun:test";

// One in-memory store for `VerificationToken` and `User`, shared by the
// library and the route — both run against it in this file (and only here:
// own segment in `scripts/run-tests.ts`, because `@/auth` and `@/lib/audit`
// are mocked away below).
type Row = { identifier: string; token: string; expires: Date };
type UserRow = {
  id: string;
  email: string | null;
  deactivatedAt: Date | null;
  platformRoleId: string | null;
};
let tokens: Row[] = [];
let users: UserRow[] = [];

function matches(row: Row, where: Record<string, unknown>): boolean {
  if (Array.isArray(where.OR)) {
    return (where.OR as Record<string, unknown>[]).some((w) => matches(row, w));
  }
  const id = where.identifier as string | { startsWith: string } | undefined;
  if (typeof id === "string" && row.identifier !== id) return false;
  if (id && typeof id === "object" && !row.identifier.startsWith(id.startsWith))
    return false;
  if (typeof where.token === "string" && row.token !== where.token)
    return false;
  const exp = where.expires as { lt: Date } | undefined;
  if (exp && !(row.expires < exp.lt)) return false;
  return true;
}

const db = {
  verificationToken: {
    deleteMany: mock(async ({ where }: { where: Record<string, unknown> }) => {
      const before = tokens.length;
      tokens = tokens.filter((r) => !matches(r, where));
      return { count: before - tokens.length };
    }),
    create: mock(async ({ data }: { data: Row }) => {
      tokens.push({ ...data });
      return data;
    }),
    findFirst: mock(
      async ({ where }: { where: Record<string, unknown> }) =>
        tokens.find((r) => matches(r, where)) ?? null,
    ),
  },
  user: {
    findUnique: mock(
      async ({ where }: { where: { id?: string; email?: string } }) =>
        users.find((u) =>
          where.id ? u.id === where.id : u.email === where.email,
        ) ?? null,
    ),
    findFirst: mock(
      async ({ where }: { where: { id: string; platformRoleId: string } }) =>
        users.find(
          (u) => u.id === where.id && u.platformRoleId === where.platformRoleId,
        ) ?? null,
    ),
  },
};

const createUser = mock(async (data: { email: string }) => {
  const row: UserRow = {
    id: `u${users.length + 1}`,
    email: data.email,
    deactivatedAt: null,
    platformRoleId: users.length === 0 ? "ADMIN" : "MEMBER",
  };
  users.push(row);
  return row;
});
const recordAudit = mock(async () => {});

mock.module("@/lib/db", () => ({ db }));
mock.module("@/auth", () => ({ createAdapter: () => ({ createUser }) }));
mock.module("@/lib/audit", () => ({ recordAudit }));
mock.module("@/lib/rbac", () => ({
  systemRoleId: (_scope: string, key: string) =>
    key === "platform_admin" ? "ADMIN" : key,
}));

import { POST } from "@/app/api/internal/login-link/route";
import {
  cliKey,
  EXAMPLE_AUTH_SECRET,
  hashLoginToken,
  issueLoginLink,
  isValidCliKey,
  LOGIN_LINK_PREFIX,
  loginLinkMinutes,
  peekLoginLink,
  redeemLoginLink,
} from "@/lib/login-link";

const SECRET = "test-secret-at-least-32-characters-long";

function request(
  body: unknown,
  headers: Record<string, string> = { "x-barynt-cli-key": cliKey(SECRET) },
) {
  return new Request("http://127.0.0.1:3000/api/internal/login-link", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  tokens = [];
  users = [];
  createUser.mockClear();
  recordAudit.mockClear();
  process.env.AUTH_SECRET = SECRET;
  process.env.AUTH_URL = "http://nas.local:3000";
});

describe("lib/login-link", () => {
  it("stores only the hash, under the account's identifier", async () => {
    const { token } = await issueLoginLink("u1");
    expect(tokens).toHaveLength(1);
    expect(tokens[0].identifier).toBe(`${LOGIN_LINK_PREFIX}u1`);
    expect(tokens[0].token).toBe(hashLoginToken(token));
    expect(tokens[0].token).not.toBe(token);
  });

  it("works exactly once", async () => {
    const { token } = await issueLoginLink("u1");
    expect(await redeemLoginLink(token)).toBe("u1");
    expect(await redeemLoginLink(token)).toBeNull();
  });

  it("doesn't use the link up when only looking at it", async () => {
    users.push({
      id: "u1",
      email: "a@example.com",
      deactivatedAt: null,
      platformRoleId: null,
    });
    const { token } = await issueLoginLink("u1");
    expect(await peekLoginLink(token)).toEqual({ email: "a@example.com" });
    expect(await peekLoginLink(token)).toEqual({ email: "a@example.com" });
    expect(await redeemLoginLink(token)).toBe("u1");
  });

  it("refuses an expired link", async () => {
    const { token } = await issueLoginLink("u1", 1);
    tokens[0].expires = new Date(Date.now() - 1000);
    expect(await peekLoginLink(token)).toBeNull();
    expect(await redeemLoginLink(token)).toBeNull();
  });

  it("refuses unknown and empty tokens", async () => {
    await issueLoginLink("u1");
    expect(await redeemLoginLink("nope")).toBeNull();
    expect(await redeemLoginLink("")).toBeNull();
  });

  it("never accepts a magic-link code row as a sign-in link", async () => {
    tokens.push({
      identifier: "a@example.com",
      token: hashLoginToken("ABCDEFGH"),
      expires: new Date(Date.now() + 60_000),
    });
    expect(await redeemLoginLink("ABCDEFGH")).toBeNull();
  });

  it("keeps only the newest link of an account", async () => {
    const first = await issueLoginLink("u1");
    const second = await issueLoginLink("u1");
    expect(await redeemLoginLink(first.token)).toBeNull();
    expect(await redeemLoginLink(second.token)).toBe("u1");
  });

  it("clamps the lifetime to 1 minute … 24 hours", () => {
    expect(loginLinkMinutes(undefined)).toBe(60);
    expect(loginLinkMinutes("30")).toBe(60);
    expect(loginLinkMinutes(0)).toBe(1);
    expect(loginLinkMinutes(10)).toBe(10);
    expect(loginLinkMinutes(99_999)).toBe(1440);
  });

  it("checks the CLI key against AUTH_SECRET", () => {
    expect(isValidCliKey(cliKey(SECRET), SECRET)).toBe(true);
    expect(isValidCliKey(cliKey("other"), SECRET)).toBe(false);
    expect(isValidCliKey("short", SECRET)).toBe(false);
    expect(isValidCliKey(null, SECRET)).toBe(false);
    expect(isValidCliKey(cliKey(SECRET), undefined)).toBe(false);
  });

  it("refuses a short AUTH_SECRET and the public one from example.env", () => {
    expect(isValidCliKey(cliKey("short-secret"), "short-secret")).toBe(false);
    expect(
      isValidCliKey(cliKey(EXAMPLE_AUTH_SECRET), EXAMPLE_AUTH_SECRET),
    ).toBe(false);
  });
});

describe("POST /api/internal/login-link", () => {
  it("creates the first account as administrator and returns a link", async () => {
    const res = await POST(request({ email: " Admin@Example.com " }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.email).toBe("admin@example.com");
    expect(body.created).toBe(true);
    expect(body.admin).toBe(true);
    expect(body.url).toStartWith("http://nas.local:3000/login/link?token=");
    expect(createUser).toHaveBeenCalledTimes(1);
    expect(recordAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "auth.loginLink.created" }),
    );

    const token = new URL(body.url).searchParams.get("token") ?? "";
    expect(await redeemLoginLink(token)).toBe("u1");
  });

  it("reuses an existing account", async () => {
    users.push({
      id: "u9",
      email: "b@example.com",
      deactivatedAt: null,
      platformRoleId: "MEMBER",
    });
    const body = await (await POST(request({ email: "b@example.com" }))).json();
    expect(body.created).toBe(false);
    expect(body.admin).toBe(false);
    expect(createUser).not.toHaveBeenCalled();
  });

  it("answers 404 without the right key", async () => {
    expect((await POST(request({ email: "a@example.com" }, {}))).status).toBe(
      404,
    );
    expect(
      (
        await POST(
          request(
            { email: "a@example.com" },
            { "x-barynt-cli-key": cliKey("wrong") },
          ),
        )
      ).status,
    ).toBe(404);
    expect(users).toHaveLength(0);
  });

  it("accepts a call from inside the container (loopback)", async () => {
    for (const xff of ["127.0.0.1", "::1", "::ffff:127.0.0.1"]) {
      const res = await POST(
        request(
          { email: "a@example.com" },
          { "x-barynt-cli-key": cliKey(SECRET), "x-forwarded-for": xff },
        ),
      );
      expect(res.status).toBe(200);
    }
  });

  it("answers 404 when a non-loopback address is in the chain", async () => {
    const res = await POST(
      request(
        { email: "a@example.com" },
        {
          "x-barynt-cli-key": cliKey(SECRET),
          "x-forwarded-for": "10.0.0.5, 127.0.0.1",
        },
      ),
    );
    expect(res.status).toBe(404);
  });

  it("answers 404 to anything that came through a proxy, key or not", async () => {
    const res = await POST(
      request(
        { email: "a@example.com" },
        { "x-barynt-cli-key": cliKey(SECRET), "x-forwarded-for": "10.0.0.5" },
      ),
    );
    expect(res.status).toBe(404);
  });

  it("answers 404 when the server has no AUTH_SECRET", async () => {
    delete process.env.AUTH_SECRET;
    expect((await POST(request({ email: "a@example.com" }))).status).toBe(404);
  });

  it("rejects a malformed address", async () => {
    expect((await POST(request({ email: "nope" }))).status).toBe(400);
    expect((await POST(request("{not json"))).status).toBe(400);
  });

  it("refuses the placeholder address of accounts without an email", async () => {
    const res = await POST(request({ email: "x@no-email.invalid" }));
    expect(res.status).toBe(400);
    expect(users).toHaveLength(0);
  });

  it("gives no link for a deactivated account", async () => {
    users.push({
      id: "u3",
      email: "gone@example.com",
      deactivatedAt: new Date(),
      platformRoleId: null,
    });
    const res = await POST(request({ email: "gone@example.com" }));
    expect(res.status).toBe(409);
    expect(tokens).toHaveLength(0);
  });
});
