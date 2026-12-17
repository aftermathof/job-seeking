import { knightPose, type Ball, type Volume } from "./knight.ts";
const { sin, cos, min, max, floor, ceil, sqrt } = Math;
const R = 2,
  N = 248,
  center = N / 2;
const NO = -200;
const tones = [
  [9, 18, 34],
  [43, 68, 107],
  [69, 97, 142],
];
// Orthographic depth buffer for just the character. Reuse it across frames;
// no DOM nodes, geometry uploads or per-pixel scene queries while swimming.
export class Figure {
  private surface?: HTMLCanvasElement;
  private image?: ImageData;
  private z = new Float32Array(N * N);
  private layer = new Float32Array(N * N);
  private material = new Uint8Array(N * N);
  private touched = new Int32Array(N * N);
  private raster({ material, path }: Volume, transform: (v: Ball) => Ball) {
    const kind = material === "ink" ? 0 : material === "cloth" ? 1 : 2;
    let count = 0;
    for (const sphere of path) {
      const [x, y, z, r] = transform(sphere);
      for (let j = ceil(y - r); j <= y + r; j++) {
        const d = r * r - (j - y) * (j - y);
        const w = sqrt(max(0, d));
        for (let i = ceil(x - w); i <= x + w; i++) {
          const p = j * N + i;
          const height = z + sqrt(max(0, d - (i - x) * (i - x)));
          if (this.layer[p] === NO) this.touched[count++] = p;
          if (height > this.layer[p]) this.layer[p] = height;
        }
      }
    }
    for (let i = 0; i < count; i++) {
      const p = this.touched[i],
        a = this.layer[p],
        b = this.z[p];
      const softness = kind === 0 ? 8 : 1.4;
      const blend = max(0, softness - Math.abs(a - b));
      this.z[p] = max(a, b) + (blend * blend) / (4 * softness);
      if (a > b) this.material[p] = kind;
      this.layer[p] = NO;
    }
  }
  constructor() {
    this.layer.fill(NO);
  }
  paint(
    ctx: CanvasRenderingContext2D,
    pose: ReturnType<typeof knightPose>,
    yaw: number,
    x: number,
    y: number,
    k: number,
  ) {
    if (!this.surface) {
      const canvas = ctx.canvas;
      this.surface = canvas.ownerDocument
        ? canvas.ownerDocument.createElement("canvas")
        : Reflect.construct(canvas.constructor, [N, N]);
      this.surface!.width = N;
      this.surface!.height = N;
      this.image = ctx.createImageData(N, N);
    }
    const s = sin(yaw),
      c = cos(yaw);
    const vertical =
        0.59 + 0.34 * Math.min(1, Math.max(0, (pose.head[1] - 28) / 7)),
      horizontal = sqrt(1 - vertical * vertical);
    const transform = ([u, h, f, r]: Ball): Ball => {
      const forward = f * c - u * s;
      return [
        center + R * (u * c + f * s),
        center + R * (horizontal * forward - vertical * h),
        R * (vertical * forward + horizontal * h),
        R * r,
      ];
    };
    const depth = this.z,
      rgba = this.image!.data;
    depth.fill(NO);
    rgba.fill(0);
    for (const part of pose.parts) this.raster(part, transform);
    for (let p = N; p < N * N - N; p++) {
      const z = depth[p];
      if (z === NO) continue;
      const right = depth[p + 1],
        left = depth[p - 1],
        up = depth[p - N],
        down = depth[p + N];
      const nx = left - right,
        ny = up - down,
        nz = 2;
      const inv = 1 / sqrt(nx * nx + ny * ny + 4);
      const light = max(0, (-0.51 * nx - 0.77 * ny + 0.38 * nz) * inv);
      const rim = (1 - nz * inv) ** 3;
      const cloth = this.material[p];
      const base = tones[cloth];
      const seam = cloth && this.material[p - N] !== cloth && up !== NO;
      const fade = min(
        1,
        max(
          0,
          ((floor(p / N) - center) * vertical - horizontal * z) / (22 * R),
        ),
      );
      const glow = light * light * (cloth ? 44 : 17) + rim * light * 34;
      const ambient = seam ? 0.37 : 1;
      const q = p * 4;
      rgba[q] = (base[0] + glow * 0.66) * ambient;
      rgba[q + 1] = (base[1] + glow + fade * 20) * ambient;
      rgba[q + 2] = (base[2] + glow * 1.22 + fade * 26) * ambient;
      rgba[q + 3] = 255 - 38 * fade;
    }
    this.surface!.getContext("2d")!.putImageData(this.image!, 0, 0);
    ctx.drawImage(
      this.surface!,
      x - (center * k) / R,
      y - (center * k) / R,
      (N * k) / R,
      (N * k) / R,
    );
    return (ball: Ball) => {
      const [u, v] = transform(ball);
      return { x: x + ((u - center) * k) / R, y: y + ((v - center) * k) / R };
    };
  }
}
