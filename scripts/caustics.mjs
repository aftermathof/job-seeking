// Refract a grid through a periodic wind wave field. Store the concentration
// of light at the receiver plane, including the folds where rays converge.
import sharp from "sharp";
const n = 1024,
  samples = 4 * n,
  tau = 2 * Math.PI;
let seed = 733;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const dx = new Float32Array(n * n),
  dy = new Float32Array(n * n);
for (let j = 0; j < 85; j++) {
  const a = rand() * tau,
    f = 4 + 37 * rand() ** 2,
    u = Math.round(f * Math.sin(a)),
    v = Math.round(f * Math.cos(a)),
    phase = rand() * tau;
  const amp = 5.6 * (5 / f) ** 1.3;
  const table = Array.from(
    { length: n },
    (_, i) => Math.sin((tau * i) / n + phase) * amp,
  );
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const d = table[(u * x + v * y) & 1023];
      dx[y * n + x] += (d * u) / f;
      dy[y * n + x] += (d * v) / f;
    }
}
const flux = new Float32Array(n * n);
for (let i = 0; i < samples; i++)
  for (let j = 0; j < samples; j++) {
    const x = i / 4,
      y = j / 4,
      p = (y | 0) * n + (x | 0),
      q = (y | 0) * n + ((i / 4 + 1) & 1023);
    const a = x % 1,
      b = y % 1;
    const interp = (v) =>
      (1 - b) * (v[p] * (1 - a) + v[q] * a) +
      b * (v[(p + n) % v.length] * (1 - a) + v[(q + n) % v.length] * a);
    const X = x + interp(dx),
      Y = y + interp(dy);
    flux[(Math.floor(Y) & 1023) * n + (Math.floor(X) & 1023)]++;
  }
await sharp(
  Buffer.from(flux.map((v) => Math.min(255, Math.pow(v / 16, 0.75) * 59))),
  { raw: { width: n, height: n, channels: 1 } },
)
  .blur(0.65)
  .webp({ quality: 90 })
  .toFile("apps/web/public/caustics.webp");
