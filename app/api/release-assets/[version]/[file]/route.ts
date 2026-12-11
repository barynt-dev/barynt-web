import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { VERSION_PATTERN } from "@/lib/releases";

/**
 * The images and clips of a release's notes (`releases/assets/<version>/<file>`)
 * for the in-app window. Only plain raster images and mp4/webm videos from a
 * version's own folder; the folder of a released version never changes, so
 * the answer is cacheable for good. Videos answer byte ranges: Safari plays
 * nothing that can't be fetched in parts.
 *
 * The file is streamed, a range only as far as it reaches: a video is
 * fetched in many small parts, and reading the whole clip for each of them
 * would hold megabytes in memory per request.
 */

const TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  mp4: "video/mp4",
  webm: "video/webm",
};

const FILE_PATTERN = /^[\w-][\w.-]*\.(png|jpe?g|gif|webp|mp4|webm)$/i;

const CACHE = "public, max-age=31536000, immutable";

/** Bytes `start` to `end` (inclusive) of the file, as a web stream. */
function stream(file: string, start?: number, end?: number): ReadableStream {
  return Readable.toWeb(
    createReadStream(file, { start, end }),
  ) as unknown as ReadableStream;
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ version: string; file: string }> },
) {
  const { version, file } = await params;
  const type = TYPES[file.split(".").pop()?.toLowerCase() ?? ""];
  if (!VERSION_PATTERN.test(version) || !FILE_PATTERN.test(file) || !type) {
    return new Response(null, { status: 404 });
  }
  const asset = path.join(process.cwd(), "releases", "assets", version, file);
  let size: number;
  try {
    const info = await stat(asset);
    if (!info.isFile()) return new Response(null, { status: 404 });
    size = info.size;
  } catch {
    return new Response(null, { status: 404 });
  }

  const range = req.headers.get("range")?.match(/^bytes=(\d*)-(\d*)$/);
  if (range && (range[1] || range[2])) {
    const start = range[1]
      ? Number(range[1])
      : Math.max(0, size - Number(range[2]));
    const end =
      range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start >= size || start > end) {
      return new Response(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${size}` },
      });
    }
    return new Response(stream(asset, start, end), {
      status: 206,
      headers: {
        "Content-Type": type,
        "Content-Range": `bytes ${start}-${end}/${size}`,
        "Content-Length": String(end - start + 1),
        "Accept-Ranges": "bytes",
        "Cache-Control": CACHE,
      },
    });
  }

  return new Response(stream(asset), {
    headers: {
      "Content-Type": type,
      "Content-Length": String(size),
      "Accept-Ranges": "bytes",
      "Cache-Control": CACHE,
    },
  });
}
