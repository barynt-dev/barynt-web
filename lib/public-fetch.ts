import type { LookupAddress } from "node:dns";
import { lookup } from "node:dns/promises";
import { request as httpRequest, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";

// Fetching a page on behalf of a person (a site's icon, a link's title, whether
// an embed may be framed — `lib/net/embed-check.ts`). The
// browser never talks to the site: this server does, so the site learns
// neither the person's address nor that they looked at the link. That makes
// this server an HTTP client for addresses people typed in, hence the
// guards: no private or local addresses (also not after a redirect), the
// default ports only, a short time and a small size.
//
// The address is checked where the connection is made, not in a lookup of
// its own beforehand: a name that answers with a public address for the
// check and a private one for the request (DNS rebinding) would otherwise
// get through.

const TIMEOUT_MS = 3000;

/** The IPv4 address hidden in an IPv6 one (mapped, compatible, NAT64,
 *  6to4), or `null` if there is none. */
function embeddedIPv4(address: string): string | null {
  const a = address.toLowerCase();
  const dotted = a.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (dotted && (a.startsWith("::") || a.startsWith("64:ff9b:"))) {
    return dotted[1];
  }
  const groups = expandIPv6(a);
  if (!groups) return null;
  const v4 = (hi: number, lo: number) =>
    `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
  // ::ffff:a.b.c.d (mapped) and ::a.b.c.d (compatible)
  if (groups.slice(0, 5).every((g) => g === 0)) {
    if (groups[5] === 0xffff || groups[5] === 0)
      return v4(groups[6], groups[7]);
  }
  // 64:ff9b::/96 (NAT64)
  if (groups[0] === 0x64 && groups[1] === 0xff9b)
    return v4(groups[6], groups[7]);
  // 2002::/16 (6to4): the IPv4 address follows the prefix
  if (groups[0] === 0x2002) return v4(groups[1], groups[2]);
  return null;
}

/** An IPv6 address as its eight 16-bit groups, or `null`. */
function expandIPv6(address: string): number[] | null {
  if (isIP(address) !== 6) return null;
  let text = address.split("%")[0];
  const dotted = text.match(/(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (dotted) {
    const [a, b, c, d] = dotted.slice(1).map(Number);
    text = `${text.slice(0, dotted.index)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const [head, tail] = text.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const fill = tail === undefined ? 0 : 8 - left.length - right.length;
  const groups = [...left, ...Array(fill).fill("0"), ...right].map((g) =>
    Number.parseInt(g, 16),
  );
  return groups.length === 8 && groups.every((g) => g >= 0 && g <= 0xffff)
    ? groups
    : null;
}

/** Whether an address is one of this machine or its network, not the internet. */
export function isPrivateAddress(address: string): boolean {
  if (address.includes(":")) {
    const a = address.toLowerCase();
    if (a === "::1" || a === "::") return true;
    if (a.startsWith("fc") || a.startsWith("fd")) return true; // unique local
    if (/^fe[89ab]/.test(a)) return true; // link local
    if (/^fe[c-f]/.test(a)) return true; // site local (deprecated)
    if (a.startsWith("ff")) return true; // multicast
    if (a.startsWith("100::")) return true; // discard
    if (a.startsWith("2001:db8:")) return true; // documentation
    const v4 = embeddedIPv4(a);
    if (v4) return isPrivateAddress(v4);
    return expandIPv6(a) === null;
  }
  const p = address.split(".").map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255))
    return true;
  const [a, b] = p;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && p[2] === 100) || // documentation
    (a === 203 && b === 0 && p[2] === 113) || // documentation
    a >= 224
  );
}

/** A host name that may be looked up: letters, digits, dots, hyphens. */
export function isPlainHost(host: string): boolean {
  return (
    host.length <= 253 &&
    isIP(host) === 0 &&
    /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(
      host,
    )
  );
}

/** A name or address that is not on the public internet. `EPRIVATE` is
 *  what a webhook card recognises in the stored error (BARY-266). */
export class PrivateAddressError extends Error {
  code = "EPRIVATE";
  constructor(host: string) {
    super(`Blocked: ${host} is in a private network (EPRIVATE)`);
  }
}

/**
 * The resolver the socket connects with: every address the name has must
 * be public, and the one used is one of those just checked — there is no
 * second lookup in between.
 */
export function publicLookup(
  hostname: string,
  options: { all?: boolean },
  callback: (
    error: NodeJS.ErrnoException | null,
    address: string | LookupAddress[],
    family?: number,
  ) => void,
): void {
  lookup(hostname, { all: true })
    .then((addresses) => {
      if (
        addresses.length === 0 ||
        addresses.some((a) => isPrivateAddress(a.address))
      ) {
        callback(new PrivateAddressError(hostname), "");
        return;
      }
      if (options.all) callback(null, addresses);
      else callback(null, addresses[0].address, addresses[0].family);
    })
    .catch((error: NodeJS.ErrnoException) => callback(error, ""));
}

/** One GET, without following a redirect. */
function get(
  url: URL,
  accept: string,
  signal: AbortSignal,
): Promise<IncomingMessage> {
  const request = url.protocol === "https:" ? httpsRequest : httpRequest;
  return new Promise((resolve, reject) => {
    const req = request(
      url,
      {
        method: "GET",
        lookup: publicLookup as never,
        signal,
        headers: { accept, "user-agent": "Barynt-link-preview" },
      },
      resolve,
    );
    req.on("error", reject);
    req.end();
  });
}

/**
 * Whether this server may fetch pages on a person's behalf at all: a link's
 * icon and title, an embed's frame headers (BARY-245). `LINK_PREVIEW=false`
 * turns every such request off — links then show their site's name and the
 * link symbol, an embed is tried without the check. Read per call, so tests
 * and a changed environment need no restart of the module.
 */
export function linkPreviewEnabled(): boolean {
  return process.env.LINK_PREVIEW !== "false";
}

export interface PublicResponse {
  body: Uint8Array;
  contentType: string;
}

/**
 * GET `start` and return the body, or `null` for anything that is not an
 * acceptable answer. Redirects are followed by hand (up to 3), so every hop
 * is checked like the first request. At most `maxBytes` are read; a longer
 * body is cut when `truncate` is set and refused otherwise. Always `null`
 * when `LINK_PREVIEW=false` (`linkPreviewEnabled`).
 */
export async function fetchPublic(
  start: URL,
  options: {
    accept: string;
    maxBytes: number;
    /** Allowed `content-type`s (the part before `;`). */
    types: RegExp;
    protocols: ("https:" | "http:")[];
    truncate?: boolean;
  },
): Promise<PublicResponse | null> {
  if (!linkPreviewEnabled()) return null;
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  try {
    let url = start;
    for (let hop = 0; hop <= 3; hop++) {
      if (!(options.protocols as string[]).includes(url.protocol)) return null;
      if (url.port !== "" || url.username !== "" || url.password !== "") {
        return null;
      }
      if (!isPlainHost(url.hostname)) return null;
      const res = await get(url, options.accept, signal);
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400) {
        res.resume();
        const location = res.headers.location;
        if (!location) return null;
        url = new URL(location, url);
        continue;
      }
      const type = (res.headers["content-type"] ?? "")
        .split(";")[0]
        .trim()
        .toLowerCase();
      if (status < 200 || status >= 300 || !options.types.test(type)) {
        res.resume();
        return null;
      }

      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of res as AsyncIterable<Buffer>) {
        size += chunk.byteLength;
        if (size > options.maxBytes) {
          if (!options.truncate) {
            res.destroy();
            return null;
          }
          chunks.push(
            chunk.subarray(0, chunk.byteLength - (size - options.maxBytes)),
          );
          res.destroy();
          break;
        }
        chunks.push(chunk);
      }
      const body = new Uint8Array(Buffer.concat(chunks));
      return body.byteLength === 0 ? null : { body, contentType: type };
    }
    return null;
  } catch {
    return null;
  }
}
