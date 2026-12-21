// The proxy always supplies a root-relative path, including any OAuth query.
// Reject network paths, backslashes and characters stripped by URL parsers.
export function loginCallback(value: unknown): string | undefined {
  if (
    typeof value !== "string" ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("\\") ||
    Array.from(value).some((c) => c.charCodeAt(0) < 32)
  )
    return undefined;
  return value;
}
