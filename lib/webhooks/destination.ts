import "server-only";
import http from "node:http";
import https from "node:https";
import { isIP } from "node:net";
import {
  isPrivateAddress,
  PrivateAddressError,
  publicLookup,
} from "@/lib/public-fetch";

// ─── Where a personal webhook may send (BARY-266) ────────────────────────────
//
// Workspace webhooks are set up by admins; personal ones by any member. A
// member mustn't be able to make the server talk to what only it can reach —
// the database, an internal admin page, a cloud metadata endpoint (SSRF).
// So a personal webhook only goes to public addresses, with the same guard
// as the link previews (`lib/public-fetch.ts`): every address a name has is
// checked where the socket connects, and the one used is one of those — no
// second lookup a rebinding DNS could answer differently. Redirects aren't
// followed anyway.
//
// An install whose automations live in its own network (n8n next to Barynt)
// allows them with WEBHOOK_ALLOW_PRIVATE_NETWORKS=true.

export { PrivateAddressError };

/** Whether personal webhooks may reach private addresses on this install.
 *  Read per call, like `linkPreviewEnabled`. */
export function privateNetworksAllowed(): boolean {
  return process.env.WEBHOOK_ALLOW_PRIVATE_NETWORKS === "true";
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
    if (isIP(host) && isPrivateAddress(host))
      return reject(new PrivateAddressError(host));
    const client = url.protocol === "https:" ? https : http;
    const req = client.request(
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
