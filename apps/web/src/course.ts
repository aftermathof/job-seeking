type Point = { x: number; y: number };
const mix = (a: Point, b: Point, u: number) => ({
  x: a.x + (b.x - a.x) * u,
  y: a.y + (b.y - a.y) * u,
});

type Coast = { left: number; right: number; top: number; bottom: number };
export function makeCourse(ports: Coast[], w: number, h: number) {
  // All four segments stay in the strip between the rows. Reserve vertical
  // clearance for the mast above the hull and its reflection below it.
  const upper = Math.max(
    ...ports.filter((_, i) => i % 2 === 0).map((p) => p.bottom),
  );
  const lower = Math.min(
    ...ports.filter((_, i) => i % 2 === 1).map((p) => p.top),
  );
  const unit = Math.min(
    1.26,
    Math.max(0.52, w / 1120),
    h / 500,
    Math.max(0.1, (lower - upper) / 110),
  );
  const points = ports.map((p, i) => ({
    x: (p.left + p.right) / 2,
    y: i % 2 ? lower - 21 * unit : upper + 50 * unit,
  }));
  let length = 0;
  const rays = points.slice(1).map((b, i) => {
    const a = points[i],
      start = length;
    length += Math.hypot(b.x - a.x, b.y - a.y);
    return { a, b, start, end: length };
  });
  function at(distance: number) {
    const d = Math.max(0, Math.min(length, distance));
    const ray = rays.find((r) => d <= r.end) ?? rays[rays.length - 1];
    return mix(ray.a, ray.b, (d - ray.start) / (ray.end - ray.start || 1));
  }
  return { unit, at, rays, length, speed: 74 * unit };
}
