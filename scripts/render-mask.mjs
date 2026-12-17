// Orthographic turntable of the supplied mask. The three-dimensional field
// is baked once; animation never needs an engine or GPU context.
import sharp from "sharp";
import { fileURLToPath } from "node:url";
const { abs, min, max, sin, cos, sqrt, atan2, PI } = Math;
const size = 160,
  res = 320;
import {surface,clip} from "./shell.mjs";
const tiles = [];
for (let i = 0; i < 64; i++) {
  const yaw = (2 * PI * i) / 64,
    c = cos(yaw),
    s = sin(yaw);
  const tilt = 0.255,
    ct = cos(tilt),
    st = sin(tilt);
  const data = new Uint8ClampedArray(res * res * 4);
  for (let py = 0; py < res; py++)
    for (let px = 0; px < res; px++) {
      const X = (px / res - 0.5) * 3.03,
        Y = (0.5 - py / res) * 3.03 + 0.2;
      let x,
        y,
        z,
        eye,
        d,
        depth = 1.8;
      for (let j = 0; j < 64; j++) {
        const Z = ct * depth - st * Y;
        x = c * X - s * Z;
        y = ct * Y + st * depth;
        z = s * X + c * Z;
        [eye, d] = surface(x, y, z);
        if (d < 0.001 || depth < -1.7) break;
        depth -= d * 0.86;
      }
      if (d > 0.002) continue;
      const e = 0.002,
        dx = surface(x + e, y, z)[1] - d,
        dy = surface(x, y + e, z)[1] - d,
        dz = surface(x, y, z + e)[1] - d;
      const norm = sqrt(dx * dx + dy * dy + dz * dz) || 1;
      const nx = (dx * c + dz * s) / norm,
        ny = (dy * ct - (dz * c - dx * s) * st) / norm,
        nz = clip((dy * st + (dz * c - dx * s) * ct) / norm);
      const sun = clip(0.75 * ny - 0.52 * nx + 0.41 * nz),
        spec = clip(-0.31 * nx + 0.44 * ny + 0.841 * nz) ** 36;
      const edge = (1 - nz) ** 3,
        sky = clip(ny * 0.45 + 0.55),
        occlusion =
          clip((0.22 - Math.hypot(abs(x) - 0.76, y - 0.46)) / 0.2) * 0.3;
      const value = clip(0.34 * sky + sun * 0.69 - occlusion);
      const p = 4 * (res * py + px);
      const sheen = spec * 67 + edge * 53;
      const grain = 2 * sin(359 * x + 13 * y) * cos(452 * y - 38 * z);
      const light = sheen + grain - clip(0.22 - nz) * 240;
      let rgb = [
        107 + 157 * value + light,
        148 + 110 * value + light,
        181 + 66 * value + light + edge * 18,
      ];
      if (z > 0 && eye < 1.09) {
        const shine = clip((eye - 0.8) * 4) * sky * sky;
        rgb =
          eye < 1
            ? [3 + shine * 24, 8 + shine * 37, 18 + shine * 56]
            : [18 + 25 * sun, 36 + 36 * sun, 62 + 50 * sun];
      }
      data.set([...rgb, 255], p);
    }
  tiles.push({
    input: await sharp(Buffer.from(data.buffer), {
      raw: { width: res, height: res, channels: 4 },
    })
      .resize(size)
      .png()
      .toBuffer(),
    left: (i % 8) * size,
    top: Math.floor(i / 8) * size,
  });
}
await sharp({
  create: {
    width: 8 * size,
    height: 8 * size,
    channels: 4,
    background: "#00000000",
  },
})
  .composite(tiles)
  .webp({ quality: 96 })
  .toFile(
    fileURLToPath(new URL("../apps/web/public/mask.webp", import.meta.url)),
  );
