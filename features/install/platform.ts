/**
 * Which device a page runs on, as far as installing Barynt as an app goes.
 * Pure — the browser's values come in as arguments, so the tests can feed
 * any user agent.
 */

/** `ios` covers iPadOS too; `other` is a desktop or an unknown system. */
export type InstallPlatform = "ios" | "android" | "other";

/** The browser, for the right wording — Safari names things differently. */
export type InstallBrowser =
  "safari" | "chrome" | "firefox" | "edge" | "samsung" | "other";

export interface NavigatorLike {
  userAgent: string;
  platform?: string;
  maxTouchPoints?: number;
}

export function detectPlatform(nav: NavigatorLike): InstallPlatform {
  const ua = nav.userAgent;
  if (/android/i.test(ua)) return "android";
  if (/iphone|ipad|ipod/i.test(ua)) return "ios";
  // iPadOS asks for the desktop site by default and then reports itself as
  // a Mac. A Mac has no touch screen, so touch points give the iPad away.
  if (
    (nav.platform === "MacIntel" || /macintosh/i.test(ua)) &&
    (nav.maxTouchPoints ?? 0) > 1
  )
    return "ios";
  return "other";
}

export function detectBrowser(userAgent: string): InstallBrowser {
  // Order matters: every one of them also says "Safari", most say "Chrome".
  if (/SamsungBrowser/i.test(userAgent)) return "samsung";
  if (/EdgA|EdgiOS|Edg\//i.test(userAgent)) return "edge";
  if (/FxiOS|Firefox/i.test(userAgent)) return "firefox";
  if (/CriOS|Chrome/i.test(userAgent)) return "chrome";
  if (/Safari/i.test(userAgent)) return "safari";
  return "other";
}

/** Opened from the home screen, not in a browser tab. */
export function isStandalone(
  matches: (query: string) => boolean,
  iosStandalone?: boolean,
): boolean {
  return (
    iosStandalone === true ||
    matches("(display-mode: standalone)") ||
    matches("(display-mode: fullscreen)") ||
    matches("(display-mode: minimal-ui)")
  );
}

/**
 * The banner waits for the second visit: someone who has just arrived
 * doesn't know yet whether Barynt is worth a place on the home screen.
 */
export const NUDGE_FROM_VISIT = 2;

export function shouldNudge(input: {
  platform: InstallPlatform;
  standalone: boolean;
  dismissed: boolean;
  visits: number;
}): boolean {
  return (
    input.platform !== "other" &&
    !input.standalone &&
    !input.dismissed &&
    input.visits >= NUDGE_FROM_VISIT
  );
}

/**
 * The pages the install card may show on: the overviews — dashboards,
 * lists and boards (the workspace's, my issues and saved views too). Never on an issue,
 * where it would sit over the comments and their field, nor in settings.
 * `path` is locale-less (`/acme/project/web/list`).
 */
const NUDGE_PAGES = [
  /^\/[^/]+\/dashboard$/,
  /^\/[^/]+\/issues(\/list)?$/,
  /^\/[^/]+\/my(\/list)?$/,
  /^\/[^/]+\/view\/[^/]+$/,
  /^\/[^/]+\/project\/[^/]+(\/(list|overview))?$/,
  /^\/[^/]+\/project\/[^/]+\/view\/[^/]+$/,
];

export function isNudgePage(path: string): boolean {
  const clean = path.replace(/\/$/, "");
  return NUDGE_PAGES.some((page) => page.test(clean));
}

/**
 * Whether installing can be offered at all (the menu entry): a phone or a
 * tablet, or any browser that handed out its install prompt (desktop
 * Chrome/Edge) — and never inside the installed app.
 */
export function canOfferInstall(input: {
  platform: InstallPlatform;
  standalone: boolean;
  hasPrompt: boolean;
}): boolean {
  if (input.standalone) return false;
  return input.platform !== "other" || input.hasPrompt;
}

/** The iOS/iPadOS major version from the user agent, or `null`. */
export function iosMajor(userAgent: string): number | null {
  // Safari's "Version/26.0" follows iOS and comes first: from iOS 26 on the
  // "CPU iPhone OS 18_6" part stays frozen at 18. Other browsers on iOS
  // have no "Version/", only that part.
  const match =
    /\bVersion\/(\d+)\./.exec(userAgent) ?? /\bOS (\d+)[_.]\d/.exec(userAgent);
  return match ? Number(match[1]) : null;
}

/** An iPad (also when it poses as a Mac). */
export function isIpad(nav: NavigatorLike): boolean {
  if (/ipad/i.test(nav.userAgent)) return true;
  return (
    (nav.platform === "MacIntel" || /macintosh/i.test(nav.userAgent)) &&
    (nav.maxTouchPoints ?? 0) > 1
  );
}

/**
 * A browser inside another app (Instagram, Facebook, LinkedIn, Slack …),
 * which can't put anything on the home screen: the page has to be opened
 * in the real browser first. On iOS such a web view drops the "Safari/"
 * token every real browser there keeps; on Android it adds "; wv)".
 */
export function isInAppBrowser(
  userAgent: string,
  platform: InstallPlatform,
): boolean {
  if (
    /FBAN|FBAV|Instagram|LinkedInApp|Line\/|Snapchat|musical_ly|Twitter/i.test(
      userAgent,
    )
  )
    return true;
  if (platform === "ios") return !/Safari\//.test(userAgent);
  if (platform === "android") return /; wv\)/.test(userAgent);
  return false;
}

/**
 * Where the Share button is, for the steps and the arrow:
 * - `bar`: Safari's bottom toolbar on an iPhone before iOS 26;
 * - `more`: behind "⋯" at the bottom right, Safari on an iPhone from iOS 26;
 * - `top`: Safari's toolbar at the top, on an iPad;
 * - `browser`: another browser on iOS — in its address bar or menu.
 */
export type ShareSpot = "bar" | "more" | "top" | "browser";

export function shareSpot(input: {
  browser: InstallBrowser;
  iosMajor: number | null;
  ipad: boolean;
}): ShareSpot {
  if (input.browser !== "safari") return "browser";
  if (input.ipad) return "top";
  return (input.iosMajor ?? 0) >= 26 ? "more" : "bar";
}
