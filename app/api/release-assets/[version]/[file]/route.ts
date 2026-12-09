import { readFile } from "node:fs/promises";
import path from "node:path";
import { VERSION_PATTERN } from "@/lib/releases";

/**
 * The images and clips of a release's notes (`releases/assets/<version>/<file>`)
 * for the in-app window. Only plain raster images and mp4/webm videos from a
 * version's own folder; the folder of a released version never changes, so
 * the answer is cacheable for good. Videos answer byte ranges: Safari plays
 * nothing that can't be fetched in parts.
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

export async function GET(
  req: Request,
  { params }: { params: Promise<{ version: string; file: string }> },
) {
  const { version, file } = await params;
  const type = TYPES[file.split(".").pop()?.toLowerCase() ?? ""];
  if (!VERSION_PATTERN.test(version) || !FILE_PATTERN.test(file) || !type) {
    return new Response(null, { status: 404 });
  }
  let bytes: Buffer;
  try {
    bytes = await readFile(
      path.join(process.cwd(), "releases", "assets", version, file),
    );
  } catch {
    return new Response(null, { status: 404 });
  }

  const range = req.headers.get("range")?.match(/^bytes=(\d*)-(\d*)$/);
  if (range && (range[1] || range[2])) {
    const size = bytes.length;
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
    return new Response(new Uint8Array(bytes.subarray(start, end + 1)), {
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

  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": type,
      "Accept-Ranges": "bytes",
      "Cache-Control": CACHE,
    },
  });
}
