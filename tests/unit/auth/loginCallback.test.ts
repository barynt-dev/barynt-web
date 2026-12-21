import { expect, it } from "bun:test";
import { loginCallback } from "@/lib/login-callback";

it("preserves local OAuth requests and rejects nonlocal login destinations", () => {
  const path =
    "/oauth/authorize?redirect_uri=https%3A%2F%2Fexample.org&state=x";
  expect(loginCallback(path)).toBe(path);
  for (const value of [
    "https://example.org",
    "//example.org",
    "/\\example.org",
    "/\t/example.org",
    ["/home"],
    undefined,
  ]) {
    expect(loginCallback(value)).toBeUndefined();
  }
});
