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
 * lists and boards (my issues and saved views too). Never on an issue,
 * where it would sit over the comments and their field, nor in settings.
 * `path` is locale-less (`/acme/project/web/list`).
 */
const NUDGE_PAGES = [
  /^\/[^/]+\/dashboard$/,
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
