import { describe, expect, it } from "bun:test";
import {
  canOfferInstall,
  detectBrowser,
  detectPlatform,
  isNudgePage,
  isStandalone,
  NUDGE_FROM_VISIT,
  shouldNudge,
} from "@/features/install/platform";

const UA = {
  iphoneSafari:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1",
  iphoneChrome:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1",
  ipadDesktop:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15",
  androidChrome:
    "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  androidSamsung:
    "Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36",
  androidFirefox:
    "Mozilla/5.0 (Android 15; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0",
  windowsEdge:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
};

describe("detectPlatform", () => {
  it("knows an iPhone", () => {
    expect(detectPlatform({ userAgent: UA.iphoneSafari })).toBe("ios");
    expect(detectPlatform({ userAgent: UA.iphoneChrome })).toBe("ios");
  });

  it("tells an iPad asking for the desktop site from a Mac by touch", () => {
    expect(
      detectPlatform({
        userAgent: UA.ipadDesktop,
        platform: "MacIntel",
        maxTouchPoints: 5,
      }),
    ).toBe("ios");
    expect(
      detectPlatform({
        userAgent: UA.ipadDesktop,
        platform: "MacIntel",
        maxTouchPoints: 0,
      }),
    ).toBe("other");
  });

  it("knows Android in any browser", () => {
    expect(detectPlatform({ userAgent: UA.androidChrome })).toBe("android");
    expect(detectPlatform({ userAgent: UA.androidSamsung })).toBe("android");
    expect(detectPlatform({ userAgent: UA.androidFirefox })).toBe("android");
  });

  it("calls a desktop other", () => {
    expect(
      detectPlatform({ userAgent: UA.windowsEdge, maxTouchPoints: 0 }),
    ).toBe("other");
  });
});

describe("detectBrowser", () => {
  it("names the browser behind the shared tokens", () => {
    expect(detectBrowser(UA.iphoneSafari)).toBe("safari");
    expect(detectBrowser(UA.iphoneChrome)).toBe("chrome");
    expect(detectBrowser(UA.androidChrome)).toBe("chrome");
    expect(detectBrowser(UA.androidSamsung)).toBe("samsung");
    expect(detectBrowser(UA.androidFirefox)).toBe("firefox");
    expect(detectBrowser(UA.windowsEdge)).toBe("edge");
  });
});

describe("isStandalone", () => {
  it("is true for iOS home-screen apps and standalone display modes", () => {
    expect(isStandalone(() => false, true)).toBe(true);
    expect(
      isStandalone((q) => q === "(display-mode: standalone)", undefined),
    ).toBe(true);
    expect(isStandalone(() => false, false)).toBe(false);
  });
});

describe("shouldNudge", () => {
  const base = {
    platform: "ios" as const,
    standalone: false,
    dismissed: false,
    visits: NUDGE_FROM_VISIT,
  };

  it("waits for the second visit", () => {
    expect(shouldNudge({ ...base, visits: 1 })).toBe(false);
    expect(shouldNudge(base)).toBe(true);
  });

  it("stays away on a desktop, in the app and once dismissed", () => {
    expect(shouldNudge({ ...base, platform: "other" })).toBe(false);
    expect(shouldNudge({ ...base, standalone: true })).toBe(false);
    expect(shouldNudge({ ...base, dismissed: true })).toBe(false);
  });
});

describe("canOfferInstall", () => {
  it("offers on phones and wherever the browser has a prompt", () => {
    expect(
      canOfferInstall({
        platform: "android",
        standalone: false,
        hasPrompt: false,
      }),
    ).toBe(true);
    expect(
      canOfferInstall({
        platform: "other",
        standalone: false,
        hasPrompt: true,
      }),
    ).toBe(true);
    expect(
      canOfferInstall({
        platform: "other",
        standalone: false,
        hasPrompt: false,
      }),
    ).toBe(false);
    expect(
      canOfferInstall({ platform: "ios", standalone: true, hasPrompt: false }),
    ).toBe(false);
  });
});

describe("isNudgePage", () => {
  it("shows on dashboards, lists and boards", () => {
    for (const path of [
      "/acme/dashboard",
      "/acme/my",
      "/acme/my/list",
      "/acme/view/open-bugs",
      "/acme/project/web",
      "/acme/project/web/",
      "/acme/project/web/list",
      "/acme/project/web/overview",
      "/acme/project/web/view/mine",
    ])
      expect(isNudgePage(path)).toBe(true);
  });

  it("stays off issues, the inbox and settings", () => {
    for (const path of [
      "/acme/issue/WEB-7",
      "/acme/inbox",
      "/acme/settings",
      "/acme/account/navigation",
      "/acme/project/web/settings",
      "/acme/project/web/members",
    ])
      expect(isNudgePage(path)).toBe(false);
  });
});
