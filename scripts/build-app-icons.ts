// Renders the install icons of the web app manifest (BARY-350) from the
// logo, into `public/icons/`. Run by hand after a logo change:
//   bun run scripts/build-app-icons.ts
// `any`: the logo on the dark surface with rounded corners, as an app icon.
// `maskable`: edge to edge, the logo inside the safe zone (the middle 80 %),
// so Android can cut it into its own shape without a white frame.
// `app/apple-icon.png`: the iPhone/iPad home screen, square (iOS rounds it
// itself and fills transparency with black).
import { mkdir, readFile } from "node:fs/promises";
import sharp from "sharp";

const SURFACE = "#0c1518";
const logo = await readFile("app/icon.svg");
await mkdir("public/icons", { recursive: true });

async function render(size: number, logoShare: number, radius: number) {
  const inner = Math.round(size * logoShare);
  const mark = await sharp(logo, { density: 1200 })
    .resize(inner, inner, { fit: "contain", background: "#0000" })
    .png()
    .toBuffer();
  const r = Math.round(size * radius);
  const frame = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${r}" ry="${r}" fill="${SURFACE}"/></svg>`,
  );
  const offset = Math.round((size - inner) / 2);
  return sharp(frame)
    .composite([{ input: mark, left: offset, top: offset }])
    .png()
    .toBuffer();
}

const out = [
  ["public/icons/icon-192.png", await render(192, 0.7, 0.22)],
  ["public/icons/icon-512.png", await render(512, 0.7, 0.22)],
  ["public/icons/icon-maskable-512.png", await render(512, 0.56, 0)],
  ["app/apple-icon.png", await render(180, 0.66, 0)],
] as const;
for (const [path, png] of out) {
  await sharp(png).toFile(path);
  console.log(path);
}
