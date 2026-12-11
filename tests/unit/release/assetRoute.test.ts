import {
  afterAll,
  beforeAll,
  describe,
  expect,
  type Mock,
  spyOn,
  test,
} from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { GET } from "@/app/api/release-assets/[version]/[file]/route";

// The images and clips of the in-app release notes
// (`/api/release-assets/<version>/<file>`), streamed, with byte ranges.

const VERSION = "9.9.9";
/** 1000 bytes, each its own index mod 256, so any slice is recognisable. */
const CLIP = Uint8Array.from({ length: 1000 }, (_, i) => i % 256);

let root: string;
let cwd: Mock<() => string>;

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), "release-assets-"));
  const dir = path.join(root, "releases", "assets", VERSION);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, "clip.webm"), CLIP);
  await writeFile(path.join(dir, "shot.png"), "png");
  await writeFile(path.join(dir, "empty.mp4"), "");
  await mkdir(path.join(dir, "folder.png"));
  await writeFile(path.join(root, "releases", "secret.png"), "no");
  cwd = spyOn(process, "cwd").mockReturnValue(root);
});

afterAll(async () => {
  cwd.mockRestore();
  await rm(root, { recursive: true, force: true });
});

function get(file: string, range?: string, version = VERSION) {
  return GET(
    new Request(`http://x/api/release-assets/${version}/${file}`, {
      headers: range ? { range } : {},
    }),
    { params: Promise.resolve({ version, file }) },
  );
}

async function bytes(res: Response) {
  return new Uint8Array(await res.arrayBuffer());
}

describe("GET /api/release-assets/<version>/<file>", () => {
  test("sends the whole file with its type, length and cache", async () => {
    const res = await get("clip.webm");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("video/webm");
    expect(res.headers.get("content-length")).toBe("1000");
    expect(res.headers.get("accept-ranges")).toBe("bytes");
    expect(res.headers.get("cache-control")).toContain("immutable");
    expect(await bytes(res)).toEqual(CLIP);
  });

  test("sends exactly the bytes of a range", async () => {
    const res = await get("clip.webm", "bytes=100-199");
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe("bytes 100-199/1000");
    expect(res.headers.get("content-length")).toBe("100");
    expect(await bytes(res)).toEqual(CLIP.slice(100, 200));
  });

  test("reads an open range to the end, and a suffix from the end", async () => {
    const open = await get("clip.webm", "bytes=990-");
    expect(open.headers.get("content-range")).toBe("bytes 990-999/1000");
    expect(await bytes(open)).toEqual(CLIP.slice(990));

    const suffix = await get("clip.webm", "bytes=-5");
    expect(suffix.headers.get("content-range")).toBe("bytes 995-999/1000");
    expect(await bytes(suffix)).toEqual(CLIP.slice(995));
  });

  test("cuts a range that runs past the end", async () => {
    const res = await get("clip.webm", "bytes=900-5000");
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe("bytes 900-999/1000");
    expect(await bytes(res)).toEqual(CLIP.slice(900));
  });

  test("refuses a range it can't serve with 416", async () => {
    for (const range of ["bytes=1000-", "bytes=500-100", "bytes=-0"]) {
      const res = await get("clip.webm", range);
      expect(res.status).toBe(416);
      expect(res.headers.get("content-range")).toBe("bytes */1000");
    }
    expect((await get("empty.mp4", "bytes=0-")).status).toBe(416);
  });

  test("answers a range it doesn't understand with the whole file", async () => {
    const res = await get("clip.webm", "bytes=0-1,5-6");
    expect(res.status).toBe(200);
    expect(await bytes(res)).toEqual(CLIP);
  });

  test("sends an empty file", async () => {
    const res = await get("empty.mp4");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-length")).toBe("0");
    expect((await bytes(res)).length).toBe(0);
  });

  test("404 for a missing file, a folder, another type or a bad path", async () => {
    expect((await get("missing.png")).status).toBe(404);
    expect((await get("folder.png")).status).toBe(404);
    expect((await get("notes.md")).status).toBe(404);
    expect((await get("../secret.png")).status).toBe(404);
    expect((await get("shot.png", undefined, "..")).status).toBe(404);
    expect((await get("shot.png", undefined, "1.1")).status).toBe(404);
  });
});
