const { abs, min, max, sin, cos, sqrt, atan2 } = Math;
const pow = (x) => abs(x) ** 2.45;
const clip = (x, a = 0, b = 1) => max(a, min(b, x));
function shell(x, y, z) {
  x = abs(x);
  const skull =
    (pow(x / (0.94 + 0.045 * y)) + pow((y + 0.26) / 0.88) + pow(z / 0.78)) **
      (1 / 2.45) -
    1;
  if (y < -0.1 || x < 0.39 || abs(z) > 0.55) return skull * 0.77;
  // Swept elliptical horns. Two unequal rounded prongs form the shallow notch.
  const a = clip(atan2((y - 0.85) / 0.63, (x - 0.68) / 0.39), -1.35, 1.12);
  const u = x - 0.68 - 0.39 * cos(a),
    v = y - 0.85 - 0.63 * sin(a);
  const r = 0.204 - 0.039 * a;
  let horn = sqrt(u * u + v * v + z * z) - r;
  if (a > 0.7) {
    const tip = (dx, dy, rad) =>
      sqrt((x - dx) ** 2 + (y - dy) ** 2 + z * z) - rad;
    horn = min(horn, tip(0.75, 1.485, 0.109), tip(0.885, 1.49, 0.104));
  }
  const d = skull * 0.77;
  return min(d, horn) - max(0.145 - abs(horn - d), 0) ** 2 / 0.58;
}
function surface(x, y, z) {
  const eye = sqrt(
    ((abs(x) - 0.488) / 0.279) ** 2 + ((y + 0.208) / 0.422) ** 2,
  );
  return [
    eye,
    z > 0 && eye < 1.23
      ? shell(x, y, z) + 0.07 * clip(5.5 * (1.09 - eye))
      : shell(x, y, z),
  ];
}
export { surface, clip };
