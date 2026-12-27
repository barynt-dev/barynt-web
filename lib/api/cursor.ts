/**
 * Cursor pagination for the public API (`app/api/v1`) — an opaque wrapper
 * around Prisma's native `cursor`/`skip: 1`/`take`, not offset (`skip: n`).
 * Issue/project lists mutate under concurrent writes — `skip` silently
 * skips or duplicates rows as the underlying set shifts between page
 * fetches; a cursor anchored to the last-seen row's `id` doesn't have that
 * problem.
 */

const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 100;

export function encodeCursor(id: string): string {
  return Buffer.from(id, "utf8").toString("base64url");
}

/**
 * The id inside a cursor, or `null` for anything `encodeCursor` didn't
 * produce. `Buffer` decodes base64url leniently (it skips characters
 * outside the alphabet: `aQ!` reads as `i`), so the result is checked by
 * encoding it again (BARY-321).
 */
export function decodeCursor(cursor: string): string | null {
  const id = Buffer.from(cursor, "base64url").toString("utf8");
  return id && encodeCursor(id) === cursor ? id : null;
}

export function parseLimit(searchParams: URLSearchParams): number {
  const raw = Number(searchParams.get("limit"));
  if (!Number.isFinite(raw) || raw <= 0) return DEFAULT_LIMIT;
  return Math.min(Math.floor(raw), MAX_LIMIT);
}

/**
 * The `cursor` query parameter: `undefined` when absent (the first page),
 * `null` when it isn't a cursor — the route answers 422 then instead of
 * quietly starting over at page one (BARY-321), as MCP already does.
 */
export function parseCursor(
  searchParams: URLSearchParams,
): string | null | undefined {
  const raw = searchParams.get("cursor");
  // `?cursor=` (empty) is a broken cursor too, not "no cursor".
  return raw === null ? undefined : decodeCursor(raw);
}
