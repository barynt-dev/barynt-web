/**
 * What a link chip derives from its URL.
 *
 * Both go through `new URL(…)` instead of custom expressions: the browser's
 * parser normalizes case, credentials, and special characters, and throws
 * on anything that isn't a URL. What it returns is therefore safe enough to
 * write into a `style` attribute.
 */

/** Only these two schemes have a host an icon could be fetched from. */
const WEB = new Set(["http:", "https:"]);

function parse(href: string): URL | null {
  try {
    return new URL(href);
  } catch {
    return null;
  }
}

/**
 * The name shown on the chip when none was given.
 *
 * `www.` is dropped — it carries no meaning and only costs space in a line
 * that's already narrow.
 */
export function hostOf(href: string): string {
  const url = parse(href);
  if (!url) return href;
  if (!WEB.has(url.protocol)) return href;
  return url.hostname.replace(/^www\./, "");
}

/**
 * The URL of the website's icon — or `null`.
 *
 * Always this app's own `/api/favicon` (BARY-245): the server fetches the
 * site's `/favicon.ico` (`lib/favicon.ts`), so the browser never contacts
 * the linked site — otherwise every site linked in an issue would learn the
 * address of everyone who opens it. Not a service like Google's either: it
 * would get to see every linked URL. The price is a lower hit rate — whoever
 * declares their icon only via a `<link rel>` in the page head has none at
 * this path, an address with its own port has none at all (the server only
 * fetches default ports), and without a session (a shared page) or with
 * `LINK_PREVIEW=false` there is none either. That's why there's a fallback
 * glyph underneath, see `richText.module.scss`.
 */
export function faviconOf(href: string): string | null {
  const url = parse(href);
  if (!url || !WEB.has(url.protocol) || url.port !== "") return null;
  return `/api/favicon?host=${encodeURIComponent(url.hostname)}`;
}

/**
 * The `style` attribute for the icon — or `undefined` if there is none.
 *
 * The host comes from `URL.hostname` and is therefore normalized and
 * percent-encoded; quotes and parentheses can't occur in it. It's still encoded as a precaution: the
 * document lives in the database, and whatever comes from there is never
 * written unchecked into an attribute.
 */
export function faviconStyle(href: string): string | undefined {
  const icon = faviconOf(href);
  if (!icon) return undefined;
  return `--favicon: url("${encodeURI(icon).replace(/["()]/g, encodeURIComponent)}")`;
}

/**
 * What someone typed as a link's address, as one to store — `figma.com`
 * becomes `https://figma.com`. `null` for anything that isn't a plain
 * web address (`javascript:`, `mailto:`, garbage).
 */
export function normalizeLinkUrl(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;
  const withScheme = /^[a-z][a-z\d+.-]*:/i.test(raw) ? raw : `https://${raw}`;
  const url = parse(withScheme);
  if (!url || !WEB.has(url.protocol)) return null;
  if (!url.hostname.includes(".") && url.hostname !== "localhost") return null;
  return url.toString();
}

/**
 * An embed's address as one to store — `https://` only: a page served over
 * plain http can't be framed in an https app anyway (mixed content).
 */
export function normalizeEmbedUrl(input: string): string | null {
  const url = normalizeLinkUrl(input);
  if (!url?.startsWith("https://")) return null;
  return embeddableForm(url);
}

/**
 * Some sites refuse framing on their ordinary pages but offer an embed
 * address of their own — a YouTube video's watch page is one. Pasted as
 * it's copied from the address bar, it becomes the form that works.
 */
function embeddableForm(url: string): string {
  const u = new URL(url);
  const host = u.hostname.replace(/^(www\.|m\.)/, "");
  const youtube =
    host === "youtu.be"
      ? u.pathname.slice(1)
      : host === "youtube.com" && u.pathname === "/watch"
        ? u.searchParams.get("v")
        : host === "youtube.com" && u.pathname.startsWith("/shorts/")
          ? u.pathname.split("/")[2]
          : null;
  if (youtube && /^[\w-]{6,20}$/.test(youtube))
    return `https://www.youtube.com/embed/${youtube}`;
  return url;
}
