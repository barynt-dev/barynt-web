import "server-only";
import https from "node:https";
import { isIP } from "node:net";
import {
  isPrivateAddress,
  PrivateAddressError,
  publicLookup,
} from "@/lib/public-fetch";

export { PrivateAddressError };

/** Exact HTTPS origins only, including any non-default port. No implicit
 * subdomains or broad opt-in for private networks. */
export function allowedInternalOrigin(url: URL): boolean {
  return (
    url.protocol === "https:" &&
    (process.env.WEBHOOK_ALLOWED_ORIGINS ?? "")
      .split(",")
      .some((entry) => entry.trim() === url.origin)
  );
}

/** Fail closed at creation. Repeat the check at socket connection time:
 * a previously public name may resolve differently by then. */
export async function allowedDestination(url: URL): Promise<boolean> {
  if (url.protocol !== "https:" || url.username || url.password) return false;
  if (allowedInternalOrigin(url)) return true;
  if (literalPrivateHost(url)) return false;
  const host = hostOf(url);
  if (isIP(host)) return true;
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), 5000);
    publicLookup(host, {}, (error) => {
      clearTimeout(timer);
      resolve(!error);
    });
  });
}

/** The URL's host as a plain name or address, without IPv6 brackets. */
function hostOf(url: URL): string {
  return url.hostname.replace(/^\[|\]$/g, "");
}

/**
 * What can be told from the address alone, at creation: `localhost` and
 * literal private addresses. A host name that resolves to one is caught at
 * delivery. `null` = fine.
 */
export function literalPrivateHost(url: URL): string | null {
  const host = hostOf(url).toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost")) return host;
  if (isIP(host) && isPrivateAddress(host)) return host;
  return null;
}

/**
 * POSTs to a public address only, and returns the response status. Same
 * contract as the `fetch` it stands in for: no redirect is followed, it
 * gives up after `timeoutMs`, and it throws when no answer came.
 */
export function postToPublicAddress(
  target: string,
  body: string,
  headers: Record<string, string>,
  timeoutMs: number,
): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = new URL(target);
    const host = hostOf(url);
    // A literal address is connected to without any lookup.
    if (literalPrivateHost(url)) return reject(new PrivateAddressError(host));
    if (url.protocol !== "https:" || url.username || url.password)
      return reject(new Error("Invalid webhook URL"));
    const req = https.request(
      url,
      {
        method: "POST",
        headers: { ...headers, "content-length": Buffer.byteLength(body) },
        lookup: publicLookup as never,
        // No shared agent: with NODE_USE_ENV_PROXY a global proxy agent
        // would resolve the host itself and skip `publicLookup`.
        agent: false,
        signal: AbortSignal.timeout(timeoutMs),
      },
      (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      },
    );
    req.on("error", reject);
    req.end(body);
  });
}
