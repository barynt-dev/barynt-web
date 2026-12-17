import { z } from "zod";

/** Why an address isn't a webhook URL — a key the dialog translates
 *  (`webhooks.url_<reason>`) and the server words in English. */
export type WebhookUrlProblem =
  | "empty"
  | "tooLong"
  | "invalid"
  | "protocol"
  | "host"
  | "credentials"
  /** Only from the server: a personal webhook to a private address. */
  | "private";

const MAX_LENGTH = 2048;

/** A name with a dot and a top-level domain (`hooks.example.com`), `localhost`,
 *  an IPv4 address or a bracketed IPv6 one. `http://test` parses as a URL but
 *  goes nowhere outside a private network's own names. */
const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
function isHost(hostname: string): boolean {
  if (hostname === "localhost") return true;
  if (IPV4.test(hostname)) return true;
  if (hostname.startsWith("[") && hostname.endsWith("]"))
    return z.ipv6().safeParse(hostname.slice(1, -1)).success;
  return z.regexes.domain.test(hostname);
}

const webhookUrl = z
  .string()
  .trim()
  .superRefine((value, ctx) => {
    const fail = (problem: WebhookUrlProblem) =>
      ctx.addIssue({ code: "custom", params: { problem } });
    if (!value) return fail("empty");
    if (value.length > MAX_LENGTH) return fail("tooLong");
    // What the delivery will parse — `URL`, not a looser pattern.
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      return fail("invalid");
    }
    const problem: WebhookUrlProblem | null =
      url.protocol !== "https:" && url.protocol !== "http:"
        ? "protocol"
        : !isHost(url.hostname)
          ? "host"
          : url.username || url.password
            ? "credentials"
            : null;
    if (problem) fail(problem);
  });

/** Checks a webhook address the same way in the dialog and on the server. */
export function checkWebhookUrl(
  raw: string,
): { ok: true; url: string } | { ok: false; problem: WebhookUrlProblem } {
  const result = webhookUrl.safeParse(raw);
  if (result.success) return { ok: true, url: result.data };
  const issue = result.error.issues[0];
  const problem =
    (issue && "params" in issue
      ? (issue.params as { problem?: WebhookUrlProblem } | undefined)?.problem
      : undefined) ?? "invalid";
  return { ok: false, problem };
}

/** A create action's failure: the text, and for the address the reason, so
 *  the dialog can show it — translated — right at the field. */
export type WebhookCreateError = {
  error: string;
  urlProblem?: WebhookUrlProblem;
};

/** The server's wording, for API-style callers and the form's fallback. */
export const WEBHOOK_URL_MESSAGES: Record<WebhookUrlProblem, string> = {
  empty: "URL is required.",
  tooLong: `The URL can be at most ${MAX_LENGTH} characters long.`,
  invalid: "Enter a valid URL.",
  protocol: "The URL must start with http:// or https://.",
  host: "The URL needs a real host name, e.g. hooks.example.com.",
  credentials: "Don't put a user name or password in the URL.",
  private: "Personal webhooks can only send to public addresses.",
};
