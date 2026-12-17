import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { lstat, readFile, rm, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { db } from "@/lib/db";

// ─── Sign-in links (BARY-270) ──────────────────────────────────────────────────
//
// A way in that needs neither HTTPS nor SMTP: someone with a shell on the
// server runs `barynt login-link you@example.com`, the CLI asks the app (from
// inside its container, `app/api/internal/login-link`) for a one-time link,
// and opening that link signs in as that account — creating it first if it
// doesn't exist yet, which on an empty instance makes it the administrator.
//
// Why it exists: passkeys only work in a secure context (HTTPS or
// localhost), and the magic link only with SMTP. A LAN install at
// `http://nas:3000` without email therefore had no way in at all, and a
// public one let whoever came first claim the first (admin) account. Shell
// access to the server is the one thing the operator surely has.
//
// The token is 32 random bytes; only its SHA-256 sits in `VerificationToken`
// (identifier `login-link:<userId>`), next to the magic-link codes but never
// confused with them — those carry the email as identifier. Redeeming
// deletes the row: a link works exactly once.

export const LOGIN_LINK_PREFIX = "login-link:";
export const LOGIN_LINK_DEFAULT_MINUTES = 60;
export const LOGIN_LINK_MAX_MINUTES = 24 * 60;

export function hashLoginToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * The key the CLI sends to `app/api/internal/login-link`. Derived from
 * `AUTH_SECRET` (which the app container has anyway, and whoever knows it can
 * forge sessions already), so no new secret has to be generated, stored or
 * rotated — and `AUTH_SECRET` itself never travels in a request.
 */
export function cliKey(secret: string): string {
  return createHmac("sha256", secret)
    .update("barynt-cli:login-link")
    .digest("hex");
}

/**
 * The secret from `example.env`: public, so a key derived from it locks
 * nothing. The installer always generates its own.
 */
export const EXAMPLE_AUTH_SECRET = "dev-secret-minimum-32-characters-long!";

/** Long enough and not the public example — otherwise the CLI key is off. */
export function isUsableCliSecret(secret: string | undefined): boolean {
  return Boolean(
    secret && secret.length >= 32 && secret !== EXAMPLE_AUTH_SECRET,
  );
}

export function isValidCliKey(
  given: string | null | undefined,
  secret: string | undefined,
): boolean {
  if (!given || !secret || !isUsableCliSecret(secret)) return false;
  const expected = Buffer.from(cliKey(secret));
  const actual = Buffer.from(given);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

// ─── Proof that the request comes from inside the container (BARY-275) ─────
//
// Before its request the CLI (`bun -e` in the app container, see
// `LOGIN_LINK_JS` in install.sh) writes a random secret into a file of its
// own in `cliProofDir()` and sends `x-barynt-cli-proof: <name>.<secret>`. The
// server reads that file, deletes it and compares: only someone who can
// create files in this container — the CLI, or whoever already has a shell
// in it — gets past. A header, an address or a leaked `AUTH_SECRET` alone
// don't, unlike the loopback check below. One proof, one request: the delete
// is the claim, and a proof older than a minute is void.

export const CLI_PROOF_HEADER = "x-barynt-cli-proof";
const CLI_PROOF = /^([0-9a-f]{32})\.([0-9a-f]{64})$/;
const CLI_PROOF_MAX_AGE_MS = 60_000;

/** Where the CLI puts its proof files. The same default as in install.sh. */
export function cliProofDir(): string {
  return process.env.BARYNT_CLI_PROOF_DIR || join(tmpdir(), "barynt-cli");
}

/**
 * Checks and uses up a proof. The directory and the file have to belong to
 * the server's own user, and the directory must not be writable for anyone
 * else — otherwise another account in the container could plant one.
 */
export async function consumeCliProof(header: string | null): Promise<boolean> {
  const match = CLI_PROOF.exec(header ?? "");
  if (!match) return false;
  const [, name, secret] = match;
  const dir = cliProofDir();
  const file = join(dir, name);
  const uid = typeof process.getuid === "function" ? process.getuid() : null;
  try {
    const dirStat = await lstat(dir);
    if (!dirStat.isDirectory() || (dirStat.mode & 0o022) !== 0) return false;
    const fileStat = await lstat(file);
    if (!fileStat.isFile()) return false;
    if (uid !== null && (dirStat.uid !== uid || fileStat.uid !== uid)) {
      return false;
    }
    if (Date.now() - fileStat.mtimeMs > CLI_PROOF_MAX_AGE_MS) {
      await rm(file, { force: true });
      return false;
    }
    const stored = Buffer.from((await readFile(file, "utf8")).trim());
    // Of two requests with the same proof only one deletes the file.
    await unlink(file);
    const given = Buffer.from(secret);
    return stored.length === given.length && timingSafeEqual(stored, given);
  } catch {
    return false;
  }
}

// Next's own server puts the peer address into `x-forwarded-for` — but only
// when the request has none: a header the client sent itself is kept. So
// this is only a fence: through Caddy (which replaces the header) it stops
// every request, on a published app port a client can fake it. The locks
// are the key (`isValidCliKey`) and the proof file (`consumeCliProof`).
const LOOPBACK = /^(127\.\d+\.\d+\.\d+|::1|::ffff:127\.\d+\.\d+\.\d+)$/;

/** No header at all (a direct call) or only loopback addresses in it. */
export function fromLoopback(forwardedFor: string | null): boolean {
  if (!forwardedFor) return true;
  return forwardedFor
    .split(",")
    .map((part) => part.trim())
    .every((part) => LOOPBACK.test(part));
}

/** Clamps a requested lifetime to 1 minute … 24 hours; default one hour. */
export function loginLinkMinutes(requested: unknown): number {
  const n = typeof requested === "number" ? Math.floor(requested) : Number.NaN;
  if (!Number.isFinite(n)) return LOGIN_LINK_DEFAULT_MINUTES;
  return Math.min(Math.max(n, 1), LOGIN_LINK_MAX_MINUTES);
}

/**
 * A fresh link token for this account. Earlier, unused links of the same
 * account stop working — only the newest one counts — and expired rows of
 * any account are cleared on the way.
 */
export async function issueLoginLink(
  userId: string,
  minutes: number = LOGIN_LINK_DEFAULT_MINUTES,
): Promise<{ token: string; expires: Date }> {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + minutes * 60_000);
  const identifier = `${LOGIN_LINK_PREFIX}${userId}`;
  // Delete and insert under a lock per account: two requests at the same
  // time would otherwise both delete first and then both insert, leaving
  // two valid links (BARY-275).
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${identifier}))`;
    await tx.verificationToken.deleteMany({
      where: {
        OR: [
          { identifier },
          {
            identifier: { startsWith: LOGIN_LINK_PREFIX },
            expires: { lt: new Date() },
          },
        ],
      },
    });
    await tx.verificationToken.create({
      data: { identifier, token: hashLoginToken(token), expires },
    });
  });
  return { token, expires };
}

async function findLink(token: string) {
  if (!token || token.length > 200) return null;
  const row = await db.verificationToken.findFirst({
    where: {
      identifier: { startsWith: LOGIN_LINK_PREFIX },
      token: hashLoginToken(token),
    },
  });
  if (!row || row.expires.getTime() <= Date.now()) return null;
  return row;
}

/**
 * Who a link would sign in as, without using it up — for the page that asks
 * "Sign in as …?" first. Link previews in chat apps fetch a URL on their
 * own; if opening the page redeemed the token, the preview bot would.
 */
export async function peekLoginLink(
  token: string,
): Promise<{ email: string | null } | null> {
  const row = await findLink(token);
  if (!row) return null;
  const user = await db.user.findUnique({
    where: { id: row.identifier.slice(LOGIN_LINK_PREFIX.length) },
    select: { email: true },
  });
  return user ? { email: user.email } : null;
}

/**
 * Uses a link up and returns the account id it belongs to, or `null` when
 * it is unknown, expired or already used. The delete is the claim: of two
 * requests racing with the same token, only one deletes the row.
 */
export async function redeemLoginLink(token: string): Promise<string | null> {
  const row = await findLink(token);
  if (!row) return null;
  const { count } = await db.verificationToken.deleteMany({
    where: { identifier: row.identifier, token: row.token },
  });
  if (count !== 1) return null;
  return row.identifier.slice(LOGIN_LINK_PREFIX.length);
}
