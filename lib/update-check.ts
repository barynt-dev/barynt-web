import "server-only";
import { APP_VERSION, GITHUB_URL } from "@/lib/app-info";

/**
 * Is a newer release of the app out? Asks GitHub and compares it with the
 * running `APP_VERSION`. Shown to platform admins only (`UserMenu`) —
 * they're the ones who can actually update.
 *
 * The channel follows the installation's `BARYNT_CHANNEL` (written by the
 * `barynt` CLI, `barynt channel beta|stable`): on `stable` only the latest
 * release counts (GitHub's `/releases/latest` never is a pre-release); on
 * `beta` the newest of the recent releases *including* pre-releases — the
 * same choice `barynt upgrade` makes, so the card never offers something the
 * CLI wouldn't install.
 *
 * The only outgoing call this app makes on its own, so it can be switched
 * off: `UPDATE_CHECK=false`. (Every outgoing connection, and its switch, is
 * listed in `docs/guide/en/administration/connections.md`.) Every failure — offline, rate limit, no release
 * yet — means "nothing to show", never an error.
 */

const API = `https://api.github.com/repos/${new URL(GITHUB_URL).pathname.slice(1)}`;

/** The answer is the same for everyone and changes rarely. */
const REVALIDATE_SECONDS = 6 * 60 * 60;
const TIMEOUT_MS = 3000;

export interface AvailableUpdate {
  version: string;
  /** The release page. */
  url: string;
}

export type UpdateChannel = "stable" | "beta";

export function updateChannel(): UpdateChannel {
  return process.env.BARYNT_CHANNEL === "beta" ? "beta" : "stable";
}

interface Version {
  core: [number, number, number];
  /** The pre-release identifiers (`beta.3` → `["beta", "3"]`); empty for a release. */
  pre: string[];
}

function parse(version: string): Version | null {
  const match = version
    .trim()
    .match(/^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/);
  if (!match) return null;
  return {
    core: [Number(match[1]), Number(match[2]), Number(match[3])],
    pre: match[4] ? match[4].split(".") : [],
  };
}

function compareIdentifiers(a: string, b: string): number {
  const an = /^\d+$/.test(a);
  const bn = /^\d+$/.test(b);
  if (an && bn) return Number(a) - Number(b);
  if (an) return -1;
  if (bn) return 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Semver precedence: the numbers first, then a pre-release sorts below its
 *  release (`1.1.0-beta.2` < `1.1.0`), numeric parts numerically
 *  (`beta.10` > `beta.9`). `null` when either isn't a version. Same rules as
 *  `version_cmp` in install.sh. */
export function compareVersions(a: string, b: string): number | null {
  const x = parse(a);
  const y = parse(b);
  if (!x || !y) return null;
  for (let i = 0; i < 3; i++) {
    if (x.core[i] !== y.core[i]) return x.core[i] - y.core[i];
  }
  if (!x.pre.length || !y.pre.length) return y.pre.length - x.pre.length;
  for (let i = 0; i < Math.min(x.pre.length, y.pre.length); i++) {
    const c = compareIdentifiers(x.pre[i], y.pre[i]);
    if (c) return c;
  }
  return x.pre.length - y.pre.length;
}

/** `true` when `latest` is a higher version than `current`. Anything that
 *  isn't a version (garbage, a nightly tag) is never "newer". */
export function isNewerVersion(latest: string, current: string): boolean {
  return (compareVersions(latest, current) ?? 0) > 0;
}

/** The highest version among release tags; drafts and garbage are skipped. */
export function newestTag(
  releases: { tag_name?: unknown; draft?: unknown }[],
): string | null {
  let newest: string | null = null;
  for (const { tag_name: tag, draft } of releases) {
    if (typeof tag !== "string" || draft === true || !parse(tag)) continue;
    if (newest === null || isNewerVersion(tag, newest)) newest = tag;
  }
  return newest;
}

async function github(path: string): Promise<unknown> {
  const res = await fetch(`${API}${path}`, {
    headers: { Accept: "application/vnd.github+json" },
    next: { revalidate: REVALIDATE_SECONDS },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  return res.ok ? res.json() : null;
}

export async function getAvailableUpdate(): Promise<AvailableUpdate | null> {
  if (process.env.UPDATE_CHECK === "false") return null;

  try {
    let tag: string | null = null;
    if (updateChannel() === "beta") {
      const list = await github("/releases?per_page=30");
      if (Array.isArray(list)) tag = newestTag(list);
    } else {
      const latest = (await github("/releases/latest")) as {
        tag_name?: unknown;
      } | null;
      if (typeof latest?.tag_name === "string") tag = latest.tag_name;
    }
    if (!tag || !isNewerVersion(tag, APP_VERSION)) return null;
    return {
      version: tag.replace(/^v/, ""),
      url: `${GITHUB_URL}/releases/tag/${encodeURIComponent(tag)}`,
    };
  } catch {
    return null;
  }
}
