import sharp from "sharp";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("../", import.meta.url)));
const dir = "workspace/desktop";
await mkdir(dir, { recursive: true });
const source = sharp("docs/brand/offer-mirror-ocean.png");
await source.clone().resize(180).png().toFile("apps/web/public/offer-touch.png");
const mask = '<svg width="1024" height="1024"><rect width="1024" height="1024" rx="216"/></svg>';
const icon = await source.resize(1024).ensureAlpha()
  .composite([{ input: Buffer.from(mask), blend: "dest-in" }]).png().toBuffer();
await sharp(icon).resize(128).png().toFile("apps/web/public/offer.png");

// ICO stores each PNG's size and offset in a 16-byte directory entry.
const sizes = [16, 24, 32, 48, 64, 128, 256];
const header = Buffer.alloc(6 + 16 * sizes.length);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
const parts = [header];
let offset = header.length;
for (const [i, size] of sizes.entries()) {
  const png = await sharp(icon).resize(size).png().toBuffer();
  const pos = 6 + 16 * i;
  header[pos] = header[pos + 1] = size % 256;
  header.writeUInt16LE(1, pos + 4);
  header.writeUInt16LE(32, pos + 6);
  header.writeUInt32LE(png.length, pos + 8);
  header.writeUInt32LE(offset, pos + 12);
  parts.push(png);
  offset += png.length;
}
await writeFile(dir + "/offer.ico", Buffer.concat(parts));
