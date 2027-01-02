"use client";

import { useSyncExternalStore } from "react";
import {
  canOfferInstall,
  detectBrowser,
  detectPlatform,
  type InstallBrowser,
  type InstallPlatform,
  iosMajor,
  isInAppBrowser,
  isIpad,
  isStandalone,
  type ShareSpot,
  shareSpot,
  shouldNudge,
} from "./platform";

/**
 * The browser's side of installing: the deferred install prompt (Chromium
 * only), whether the page runs as the installed app, how often this browser
 * came back, and whether the banner was dismissed. One store, read through
 * `useInstallState()`.
 */

/** Chromium's event; not in the DOM typings. */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISSED_KEY = "barynt:installNudgeDismissed";
const VISITS_KEY = "barynt:visits";
/** Set once per tab session, so a reload doesn't count as a visit. */
const SESSION_KEY = "barynt:visitCounted";

let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();

function emit() {
  snapshot = null;
  for (const listener of listeners) listener();
}

function read(key: string, store: () => Storage): string | null {
  try {
    return store().getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string, store: () => Storage) {
  try {
    store().setItem(key, value);
  } catch {
    // Storage blocked: the state only lasts until the next reload.
  }
}

// Registered as the module loads — the event may come right after the page
// does, before any component has mounted. Chromium would otherwise show its
// own mini-infobar; the banner and the menu entry take its place.
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferred = event as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    installed = true;
    emit();
  });
  if (!read(SESSION_KEY, () => sessionStorage)) {
    write(SESSION_KEY, "1", () => sessionStorage);
    const visits = Number(read(VISITS_KEY, () => localStorage)) || 0;
    write(VISITS_KEY, String(visits + 1), () => localStorage);
  }
}

export interface InstallState {
  platform: InstallPlatform;
  browser: InstallBrowser;
  /** iOS/iPadOS major version, `null` elsewhere. */
  iosMajor: number | null;
  /** Inside another app's browser: open in the real one first. */
  inApp: boolean;
  /** Where Share sits on iOS (steps and arrow). */
  shareSpot: ShareSpot;
  /** Runs as the installed app (or was just installed). */
  standalone: boolean;
  /** The browser offers its own install dialog (`promptInstall`). */
  hasPrompt: boolean;
  /** The banner is due. */
  nudge: boolean;
  /** Installing can be offered at all — the menu entry. */
  offer: boolean;
}

const SERVER: InstallState = {
  platform: "other",
  browser: "other",
  iosMajor: null,
  inApp: false,
  shareSpot: "browser",
  standalone: true,
  hasPrompt: false,
  nudge: false,
  offer: false,
};

let snapshot: InstallState | null = null;

function compute(): InstallState {
  const platform = detectPlatform(navigator);
  const standalone =
    installed ||
    isStandalone(
      (query) => window.matchMedia(query).matches,
      (navigator as Navigator & { standalone?: boolean }).standalone,
    );
  const hasPrompt = deferred !== null;
  const browser = detectBrowser(navigator.userAgent);
  const major = platform === "ios" ? iosMajor(navigator.userAgent) : null;
  return {
    platform,
    browser,
    iosMajor: major,
    inApp: isInAppBrowser(navigator.userAgent, platform),
    shareSpot: shareSpot({ browser, iosMajor: major, ipad: isIpad(navigator) }),
    standalone,
    hasPrompt,
    nudge: shouldNudge({
      platform,
      standalone,
      dismissed: read(DISMISSED_KEY, () => localStorage) === "1",
      visits: Number(read(VISITS_KEY, () => localStorage)) || 0,
    }),
    offer: canOfferInstall({ platform, standalone, hasPrompt }),
  };
}

function getSnapshot(): InstallState {
  snapshot ??= compute();
  return snapshot;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = () => emit();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/**
 * The install state. On the server and during hydration it says
 * "standalone" — nothing to offer — so the banner and the menu entry only
 * appear once the browser has been asked.
 */
export function useInstallState(): InstallState {
  return useSyncExternalStore(subscribe, getSnapshot, () => SERVER);
}

export function dismissInstallNudge() {
  write(DISMISSED_KEY, "1", () => localStorage);
  emit();
}

/**
 * Opens the browser's own install dialog. `true` when the person installed;
 * the prompt can be used once, so it is gone either way afterwards.
 */
export async function promptInstall(): Promise<boolean> {
  const event = deferred;
  if (!event) return false;
  deferred = null;
  // A stale prompt the browser refuses: no dialog, and the store still has
  // to hear the prompt is gone — the window falls back to the steps
  // (BARY-353).
  try {
    await event.prompt();
    const { outcome } = await event.userChoice;
    if (outcome === "accepted") installed = true;
    return outcome === "accepted";
  } catch (error) {
    console.warn("[install] the install prompt failed", error);
    return false;
  } finally {
    emit();
  }
}
