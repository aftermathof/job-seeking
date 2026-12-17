// Coordinates in the swimmer's frame: starboard, up, forward. Radius is
// interpolated with position, so each stroke changes the entire silhouette.
export type Ball = [number, number, number, number];
export type Volume = { material: "ink" | "cloth" | "fold"; path: Ball[] };
const { sin, cos, PI } = Math;
function sweep(a: Ball, b: Ball, c: Ball, d: Ball, steps = 24) {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps,
      s = 1 - t;
    return a.map(
      (x, j) =>
        s * s * s * x +
        3 * s * s * t * b[j] +
        3 * s * t * t * c[j] +
        t * t * t * d[j],
    ) as Ball;
  });
}

export function knightPose(phase: number, effort: number, turn: number) {
  const parts: Volume[] = [];
  const add = (path: Ball[], material: Volume["material"] = "ink") =>
    parts.push({ path, material });
  const lean = 1.28 * (1 - effort) + 0.095;
  const pitch = sin(lean),
    forward = cos(lean);
  const roll = sin(phase) * (0.08 + 0.17 * effort);
  // Spine tilts from treading water to a prone crawl. Limbs remain attached
  // to the same moving hip and shoulder volumes throughout that transition.
  function frame(s: number, h: number, f: number, r: number): Ball {
    const u = s * cos(roll) - h * sin(roll),
      v = h * cos(roll) + s * sin(roll);
    return [
      u + turn * 0.012 * f * f,
      6 + v * forward + f * pitch,
      v * -pitch + f * forward,
      r,
    ];
  }
  add(
    sweep(
      frame(0, 0, 11, 6.5),
      frame(0, 0, 2, 10.4),
      frame(0, 0, -10, 7.9),
      frame(0, 0, -16, 11),
      18,
    ),
  );
  const feet: Ball[] = [],
    hands: Ball[] = [];
  for (const side of [-1, 1]) {
    const stroke = phase + (side < 0 ? PI : 0);
    const beat = sin(phase * 3) * side;
    const bend = 0.5 + 0.5 * beat;
    const lift = 0.5 + 0.5 * side * sin(phase * 3 - 0.78);
    const foot = frame(
      side * (11 + 5 * bend),
      -9 + 17 * lift,
      -42 + 10 * bend,
      0.23,
    );
    feet.push(foot);
    // A broad haunch curves into a single pointed foot without a knee seam.
    add(
      sweep(
        frame(side * 4, 0, -15, 7.7),
        frame(side * 12, beat * 5, -19, 9.6),
        frame(side * (15 + 7 * bend), -4 + 15 * bend, -30 + 6 * bend, 4.2),
        foot,
      ),
    );
    const recover = Math.max(0, -sin(stroke));
    const reach = cos(stroke);
    const hand = frame(
      side * (18 + 8 * sin(stroke) ** 2),
      -7 + recover * 22,
      effort * (26 * reach + 4) - (1 - effort) * (10 + side * 4),
      0.28,
    );
    hands.push(hand);
    add(
      sweep(
        frame(side * 6, 0, 3, 5.9),
        frame(
          side * (14 + recover * 5),
          3 + recover * 19,
          4 + effort * reach * 12,
          5.4,
        ),
        frame(
          side * (20 + recover * 10),
          -6 + recover * 24,
          hand[2] * forward - 3,
          3.8,
        ),
        hand,
      ),
    );
  }
  const bob = sin(phase * 2) * 1.2;
  const head: Ball = [roll * 4, 27 + pitch * 9 + bob, 3 + forward * 13, 1];
  // Raised collar, draped around the base of the mask.
  add(
    sweep(
      [-16, 13, head[2] - 4, 2.3],
      [-13, 3, head[2] + 8, 6],
      [12, 3, head[2] + 8, 6],
      [16, 14, head[2] - 4, 2.3],
    ),
    "fold",
  );
  add(
    sweep(
      [-17, 13, head[2] - 3, 2],
      [-14, 14, head[2] - 17, 6],
      [13, 15, head[2] - 16, 6],
      [17, 13, head[2] - 3, 2],
    ),
    "cloth",
  );
  // Forked hems have different lengths and phase lag, sweeping over the back.
  for (const side of [-1, 1])
    for (let layer = 0; layer < 3; layer++) {
      const wave = sin(phase - layer * 0.96 + side * 0.5);
      const spread = (1 - effort) * 19 + 6;
      const wind = turn * 14;
      const edge = side * (13 + spread + 3 * layer) + wind;
      add(
        sweep(
          [side * 6, 10 + layer * 2, head[2] - 3, 5.4],
          [side * 17, 4 + layer * 2, head[2] - 8, 6],
          [edge * 0.83, 6 + 5 * layer + wave * 4, -6 - 9 * effort, 3.4],
          [
            edge,
            13 + 4 * layer + wave * 6,
            -10 - 18 * effort + layer * 3,
            0.16,
          ],
        ),
        layer === 1 ? "fold" : "cloth",
      );
    }
  return { parts, feet, hands, head };
}
