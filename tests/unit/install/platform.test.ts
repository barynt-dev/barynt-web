import { describe, expect, it } from "bun:test";
import {
  canOfferInstall,
  detectBrowser,
  detectPlatform,
  iosMajor,
  isInAppBrowser,
  isIpad,
  isNudgePage,
  isStandalone,
  NUDGE_FROM_VISIT,
  shareSpot,
  shouldNudge,
} from "@/features/install/platform";

const UA = {
  iphoneSafari:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1",
  iphoneChrome:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1",
  ipadDesktop:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15",
  iphoneSafari26:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1",
  iphoneInstagram:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 360.0.0.0",
  iphoneSlack:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
  androidWebView:
    "Mozilla/5.0 (Linux; Android 15; Pixel 9; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36",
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
      "/acme/issues",
      "/acme/issues/list",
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

describe("iosMajor", () => {
  it("reads Safari's version, which follows iOS", () => {
    expect(iosMajor(UA.iphoneSafari)).toBe(18);
    expect(iosMajor(UA.iphoneSafari26)).toBe(26);
    expect(iosMajor(UA.ipadDesktop)).toBe(18);
  });

  it("falls back to the OS part in other browsers", () => {
    expect(iosMajor(UA.iphoneChrome)).toBe(18);
  });

  it("is null without either", () => {
    expect(iosMajor(UA.androidFirefox)).toBeNull();
  });
});

describe("isIpad", () => {
  it("knows an iPad posing as a Mac by its touch points", () => {
    expect(
      isIpad({
        userAgent: UA.ipadDesktop,
        platform: "MacIntel",
        maxTouchPoints: 5,
      }),
    ).toBe(true);
    expect(
      isIpad({
        userAgent: UA.ipadDesktop,
        platform: "MacIntel",
        maxTouchPoints: 0,
      }),
    ).toBe(false);
  });

  it("is not an iPhone", () => {
    expect(isIpad({ userAgent: UA.iphoneSafari, maxTouchPoints: 5 })).toBe(
      false,
    );
  });
});

describe("isInAppBrowser", () => {
  it("spots named apps and iOS web views without Safari/", () => {
    expect(isInAppBrowser(UA.iphoneInstagram, "ios")).toBe(true);
    expect(isInAppBrowser(UA.iphoneSlack, "ios")).toBe(true);
    expect(isInAppBrowser(UA.androidWebView, "android")).toBe(true);
  });

  it("leaves real browsers alone", () => {
    expect(isInAppBrowser(UA.iphoneSafari, "ios")).toBe(false);
    expect(isInAppBrowser(UA.iphoneChrome, "ios")).toBe(false);
    expect(isInAppBrowser(UA.androidChrome, "android")).toBe(false);
    expect(isInAppBrowser(UA.windowsEdge, "other")).toBe(false);
  });
});

describe("shareSpot", () => {
  it("is in the bottom bar before iOS 26, behind ⋯ from it", () => {
    expect(shareSpot({ browser: "safari", iosMajor: 18, ipad: false })).toBe(
      "bar",
    );
    expect(shareSpot({ browser: "safari", iosMajor: 26, ipad: false })).toBe(
      "more",
    );
    expect(shareSpot({ browser: "safari", iosMajor: null, ipad: false })).toBe(
      "bar",
    );
  });

  it("is at the top on an iPad, in the browser's own place elsewhere", () => {
    expect(shareSpot({ browser: "safari", iosMajor: 26, ipad: true })).toBe(
      "top",
    );
    expect(shareSpot({ browser: "chrome", iosMajor: 26, ipad: false })).toBe(
      "browser",
    );
  });
});
