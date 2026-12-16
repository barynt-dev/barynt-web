// How a webhook's last delivery went, in words a person can act on — pure,
// no React, so it's testable and the list only renders.

/** The colour a delivery gets: the usual HTTP classes, plus `none` for a
 *  webhook that never delivered and `error` for no answer at all. */
export type DeliveryHealth = "none" | "2xx" | "3xx" | "4xx" | "5xx" | "error";

export function deliveryHealth(delivery: {
  lastDeliveryAt: Date | null;
  lastDeliveryStatus: number | null;
}): DeliveryHealth {
  if (!delivery.lastDeliveryAt) return "none";
  const status = delivery.lastDeliveryStatus;
  if (status === null) return "error";
  if (status < 300) return "2xx";
  if (status < 400) return "3xx";
  if (status < 500) return "4xx";
  return "5xx";
}

/** Whether the last delivery needs a look: refused, failed or unanswered. */
export function deliveryFailed(health: DeliveryHealth): boolean {
  return health === "4xx" || health === "5xx" || health === "error";
}

/** The standard reason phrases — the same in every language. */
export const REASON_PHRASES: Record<number, string> = {
  200: "OK",
  201: "Created",
  202: "Accepted",
  204: "No Content",
  301: "Moved Permanently",
  302: "Found",
  307: "Temporary Redirect",
  308: "Permanent Redirect",
  400: "Bad Request",
  401: "Unauthorized",
  403: "Forbidden",
  404: "Not Found",
  405: "Method Not Allowed",
  408: "Request Timeout",
  410: "Gone",
  413: "Content Too Large",
  415: "Unsupported Media Type",
  422: "Unprocessable Content",
  429: "Too Many Requests",
  500: "Internal Server Error",
  501: "Not Implemented",
  502: "Bad Gateway",
  503: "Service Unavailable",
  504: "Gateway Timeout",
};

const EXPLAINED = [
  200, 201, 202, 204, 301, 302, 307, 308, 400, 401, 403, 404, 405, 408, 410,
  413, 415, 422, 429, 500, 501, 502, 503, 504,
] as const;

type Explained = (typeof EXPLAINED)[number];

/** The message key (`webhooks.http.<key>`) that explains a status: the code
 *  itself where it has its own text, else its class. */
export type StatusExplanation =
  | `c${Explained}`
  | "c2xx"
  | "c3xx"
  | "c4xx"
  | "c5xx";

export function statusExplanation(status: number): StatusExplanation {
  if ((EXPLAINED as readonly number[]).includes(status))
    return `c${status as Explained}`;
  if (status < 300) return "c2xx";
  if (status < 400) return "c3xx";
  if (status < 500) return "c4xx";
  return "c5xx";
}

/** What kind of failure a connection error was (`webhooks.net.<kind>`),
 *  read from the message `deliverOne` stored — Node's codes where it has
 *  them (`fetch failed (ECONNREFUSED)`). */
export type NetworkFailure =
  | "blocked"
  | "timeout"
  | "dns"
  | "refused"
  | "reset"
  | "tls"
  | "other";

export function networkFailure(message: string | null): NetworkFailure {
  const m = message ?? "";
  if (/EPRIVATE/.test(m)) return "blocked";
  if (/timeout|timed out|abort/i.test(m)) return "timeout";
  if (/ENOTFOUND|EAI_AGAIN|getaddrinfo/i.test(m)) return "dns";
  if (/ECONNREFUSED/i.test(m)) return "refused";
  if (/ECONNRESET|EPIPE|socket|UND_ERR_CLOSED/i.test(m)) return "reset";
  if (/CERT|SSL|TLS|self[- ]signed|UNABLE_TO_VERIFY/i.test(m)) return "tls";
  return "other";
}
