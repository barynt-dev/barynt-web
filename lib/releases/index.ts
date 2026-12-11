import "server-only";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fromMarkdown } from "@/lib/richtext/fromMarkdown";
import type { PMDoc, PMNode } from "@/lib/richtext/types";
import { compareVersions } from "@/scripts/release/notes";
import { toAppMarkdown } from "./markdown";

/**
 * The release notes the app ships with: `releases/<version>.md` (English)
 * and `<version>.de.md` (German), written for the GitHub release
 * (`.github/workflows/release.yml`) and shown again in the app's window
 * (`features/releases`). `releases/` travels with the build
 * (`outputFileTracingIncludes`, `next.config.ts`).
 *
 * `turbopackIgnore`: the folder is only known at runtime, so Turbopack would
 * otherwise trace the whole project for these reads and ship every source
 * file, test and doc with the server. What is needed is listed above.
 */

export const RELEASES_DIR = path.join(
  /* turbopackIgnore: true */ process.cwd(),
  "releases",
);

/** The one shape a version may have — it ends up in a file name. */
export const VERSION_PATTERN = /^\d+\.\d+\.\d+$/;

/** Every version with notes up to `upTo` (the running one), newest first.
 *  Notes of a version that isn't out yet stay hidden. */
export async function listReleaseVersions(
  upTo: string,
  dir = RELEASES_DIR,
): Promise<string[]> {
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    return [];
  }
  return names
    .map((name) => name.match(/^(\d+\.\d+\.\d+)\.md$/)?.[1])
    .filter((v): v is string => !!v && compareVersions(v, upTo) <= 0)
    .sort((a, b) => compareVersions(b, a));
}

/** The notes of one version as a document, in the viewer's language when
 *  that file exists, otherwise in English. `null` for an unknown version. */
export async function readReleaseNotes(
  version: string,
  locale: string,
  dir = RELEASES_DIR,
): Promise<PMDoc | null> {
  if (!VERSION_PATTERN.test(version)) return null;
  const candidates = [
    ...(locale === "de" ? [`${version}.de.md`] : []),
    `${version}.md`,
  ];
  for (const name of candidates) {
    try {
      const markdown = await readFile(path.join(dir, name), "utf8");
      return withVideos(fromMarkdown(toAppMarkdown(markdown)));
    } catch {
      // try the next one
    }
  }
  return null;
}

const VIDEO_TYPES: Record<string, string> = {
  mp4: "video/mp4",
  webm: "video/webm",
};

/**
 * Videos in the notes are written like images, `![What it shows](assets/1.1.0/clip.mp4)`,
 * on a line of their own. Markdown has no video, so such a paragraph becomes
 * an attachment node the window plays as a muted loop, the alt text as its
 * caption.
 */
export function withVideos(doc: PMDoc): PMDoc {
  const content = (doc.content ?? []).map((node): PMNode => {
    const only = node.type === "paragraph" ? node.content : undefined;
    if (only?.length !== 1 || only[0].type !== "image") return node;
    const src = String(only[0].attrs?.src ?? "");
    const type = VIDEO_TYPES[src.split(/[?#]/)[0].split(".").pop() ?? ""];
    if (!type) return node;
    return {
      type: "attachment",
      attrs: {
        url: src,
        name: String(only[0].attrs?.alt ?? ""),
        mimeType: type,
        width: 2000,
        loop: true,
      },
    };
  });
  return { ...doc, content };
}
