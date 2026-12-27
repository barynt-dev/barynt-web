import { beforeEach, describe, expect, it, mock } from "bun:test";
import type { NextRequest } from "next/server";

const mockPost = mock();
mock.module("@/auth", () => ({
  handlers: { GET: mock(), POST: mockPost },
}));

const { POST } = await import("@/app/api/auth/[...nextauth]/route");

const post = (path: string) =>
  POST({
    nextUrl: new URL(`http://devserver:3003${path}`),
  } as unknown as NextRequest);

describe("POST /api/auth/* (BARY-313)", () => {
  beforeEach(() => {
    mockPost.mockReset();
    mockPost.mockResolvedValue(new Response(null, { status: 200 }));
  });

  it("closes Auth.js's own sign-in start", async () => {
    expect((await post("/api/auth/signin/github")).status).toBe(404);
    expect((await post("/api/auth/signin")).status).toBe(404);
    expect(mockPost).not.toHaveBeenCalled();
  });

  it("passes callbacks and sign-out through", async () => {
    await post("/api/auth/callback/webauthn");
    await post("/api/auth/callback/login-link");
    await post("/api/auth/signout");
    expect(mockPost).toHaveBeenCalledTimes(3);
  });
});
