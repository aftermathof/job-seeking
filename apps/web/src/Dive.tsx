import { useEffect, useRef } from "react";
const { sin, cos, PI, max, min } = Math;
const tau = PI * 2;
const surface = new Image();
surface.src = "/caustics.webp";
type C = CanvasRenderingContext2D;
function ease(a: number, b: number, t: number) {
  const x = min(1, max(0, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
}
function disc(c: C, x: number, y: number, r: number) {
  c.beginPath();
  c.arc(x, y, r, 0, tau);
  c.fill();
}
// A flexing spine and forked tail, in units of one body length.
function fish(
  c: C,
  x: number,
  y: number,
  length: number,
  phase: number,
  alpha: number,
) {
  c.save();
  c.translate(x, y);
  c.rotate(-0.12 + 0.07 * sin(phase * 0.54));
  c.scale(length, Math.abs(length));
  c.globalAlpha = alpha;
  const tail = -0.58 + 0.095 * cos(phase),
    bend = 0.075 * sin(phase);
  c.fillStyle = "#001329";
  c.beginPath();
  c.moveTo(0.51, 0);
  c.bezierCurveTo(0.3, -0.21, 0.12, -0.16, 0.04, -0.16);
  c.lineTo(-0.11, -0.26);
  c.lineTo(-0.09, -0.14);
  c.quadraticCurveTo(-0.29, -0.08, -0.36, bend - 0.032);
  c.lineTo(tail, bend - 0.17);
  c.lineTo(tail + 0.09, bend);
  c.lineTo(tail, bend + 0.17);
  c.lineTo(-0.36, bend + 0.032);
  c.lineTo(-0.16, 0.12);
  c.lineTo(-0.18, 0.18);
  c.lineTo(-0.04, 0.14);
  c.quadraticCurveTo(0.27, 0.21, 0.51, 0);
  c.fill();
  c.strokeStyle = "#b3efff78";
  c.lineWidth = 0.014;
  c.beginPath();
  c.moveTo(0.46, -0.032);
  c.quadraticCurveTo(0.23, -0.21, 0.04, -0.15);
  c.stroke();
  c.restore();
}
function scene(c: C) {
  let seed = 1993;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const particles = Array.from({ length: 3600 }, () => [
    rnd(),
    rnd(),
    rnd(),
    rnd(),
  ]);
  const w = c.canvas.width,
    h = c.canvas.height,
    s = min(w, h) / 840;
  const orb = document.createElement("canvas");
  orb.width = orb.height = 96;
  const b = orb.getContext("2d")!;
  const g = b.createRadialGradient(48, 48, 0, 48, 48, 46);
  for (const [offset, color] of [
    [0, "#0023450a"],
    [0.72, "#00253c42"],
    [0.86, "#00375788"],
    [0.96, "#c3ffffc9"],
    [1, "#b5ffff00"],
  ] as const)
    g.addColorStop(offset, color);
  b.fillStyle = g;
  disc(b, 48, 48, 46);
  b.lineCap = "round";
  for (const [a, r, width, span] of [
    [3.65, 37, 8, 0.78],
    [0.58, 41, 4, 1.1],
    [4.64, 39, 4, 0.17],
  ]) {
    b.strokeStyle = "#efffffe6";
    b.lineWidth = width;
    b.beginPath();
    b.arc(48, 48, r, a, a + span);
    b.stroke();
  }
  return (t: number) => {
    const depth = ease(0.8, 4.98, t),
      light = 1 - ease(1.48, 4.72, t),
      sun = w * (0.41 + 0.033 * sin(t));
    const wave = h * (1.26 - 1.55 * ease(0.14, 1.24, t));
    const edge = (x: number) =>
      wave +
      h *
        (0.052 * sin((9 * x) / w + 3 * t) +
          0.027 * sin((19 * x) / w - 4 * t) +
          0.013 * sin(x * 0.07 + t * 5) +
          0.004 * sin(x * 0.23));
    c.clearRect(0, 0, w, h);
    c.save();
    if (t < 1.25) {
      c.beginPath();
      c.moveTo(0, h);
      for (let x = 0; x < w + 4; x += 3) c.lineTo(x, edge(x));
      c.lineTo(w, h);
      c.clip();
    }
    const water = c.createLinearGradient(0, max(0, wave), 0, h);
    water.addColorStop(0, "#9dedff");
    water.addColorStop(0.23, "#128fb9");
    water.addColorStop(0.68, "#03507d");
    water.addColorStop(1, "#002747");
    c.fillStyle = water;
    c.fillRect(0, 0, w, h);
    const deep = c.createLinearGradient(0, 0, 0, h);
    deep.addColorStop(0, "#033863");
    deep.addColorStop(0.5, "#001834");
    deep.addColorStop(1, "#000511");
    c.globalAlpha = ease(0.88, 3.5, t);
    c.fillStyle = deep;
    c.fillRect(0, 0, w, h);
    c.globalAlpha = 1;
    const glow = c.createRadialGradient(sun, 0, 0, sun, 0, h * 0.91);
    glow.addColorStop(0, "#efffff");
    glow.addColorStop(0.25, "#76faff76");
    glow.addColorStop(1, "#1399da00");
    c.globalAlpha = light;
    c.fillStyle = glow;
    c.fillRect(0, 0, w, h);
    // Foreshortened underside of the surface. Slice spacing contracts
    // toward the vanishing line as the camera drops.
    c.globalCompositeOperation = "lighter";
    if (surface.naturalWidth && light > 0) {
      const horizon = h * (0.45 - 0.42 * ease(0.8, 3.6, t));
      for (let y = 0; y < horizon; y += 3) {
        const v = y / horizon,
          scale = 1 - 0.69 * v;
        c.globalAlpha = 0.64 * light * (1 - v) ** 1.6;
        c.drawImage(
          surface,
          80 + sin(t * 2 + v * 10) * 8,
          45 + (v * 570) / (1.75 - v) + t * 22,
          740,
          5,
          -w * 0.5 * scale + 12 * sin(t * 3 + v * 23),
          y,
          w * (1 + scale),
          3,
        );
      }
    }
    for (let j = 0; j < 82 && light > 0; j++) {
      const [a, b, d, f] = particles[j],
        u = (a - 0.5) * 1.6 + 0.04 * sin(2 * t + f * 12);
      c.save();
      c.translate(sun + u * w * 0.21, 0);
      c.rotate(-u);
      const r = (0.002 + 0.093 * b ** 3) * h;
      const beam = c.createLinearGradient(-r, 0, r, 0);
      beam.addColorStop(0, "#8eeaff00");
      beam.addColorStop(0.5, "#acfaff");
      beam.addColorStop(1, "#8eeaff00");
      c.fillStyle = beam;
      c.globalAlpha =
        light * (0.013 + 0.049 * d) * (0.74 + 0.26 * sin(t * 3 + f * 16));
      c.beginPath();
      c.moveTo(-r * 0.3, 0);
      c.lineTo(r * 0.3, 0);
      c.lineTo(r, h * 1.65);
      c.lineTo(-r, h * 1.65);
      c.fill();
      c.restore();
    }
    c.globalCompositeOperation = "source-over";
    // Schools at three distances. The camera passes underneath each school.
    for (let group = 0; group < 3; group++) {
      const p = t - 1.06 - group * 0.62,
        z = [0.52, 0.89, 1.52][group];
      for (let j = 0; j < [88, 46, 13][group]; j++) {
        const [a, b, d, f] = particles[140 + group * 90 + j];
        const x = (0.95 - p * 0.49 + (a - 0.5) * 1.16) * w;
        const y =
          h *
          (0.83 -
            p * 0.34 +
            (b - 0.5) * (0.08 + 0.35 * a) +
            0.09 * sin(a * 6 + group + p) +
            0.026 * sin(p * 3 + f * 6));
        if (y < -100 || y > h + 100 || x < -130 || x > w + 130) continue;
        fish(
          c,
          group === 1 ? w - x : x,
          y,
          (group === 1 ? 1 : -1) * (16 + 34 * d) * s * z,
          8 * p + f * 18,
          (0.31 + group * 0.24) * ease(-0.25, 0.54, p),
        );
      }
    }
    // Uneven canyon walls rise past the lens, far ridge first.
    for (let layer = 0; layer < 3; layer++) {
      c.globalAlpha = 0.46 + 0.24 * layer;
      c.fillStyle = ["#075077", "#01223b", "#00091a"][layer];
      c.beginPath();
      c.moveTo(0, h);
      for (let i = 0; i <= 480; i++) {
        const u = i / 480;
        const ridge =
          0.32 * cos(u * 5.7 + layer * 0.28) +
          0.066 * sin(26 * u + layer) +
          0.038 * cos(67 * u) +
          0.017 * sin(i * 0.54) +
          0.018 * particles[i][0];
        c.lineTo(
          u * w,
          h * (1.61 + 0.17 * layer - 0.95 * ease(2.15, 4.72, t) - ridge),
        );
      }
      c.lineTo(w, h);
      c.fill();
    }
    c.fillStyle = "#c4faff";
    for (const [a, b, d, f] of particles.slice(0, 530)) {
      const y = (b + 4 - t * (0.05 + d * 0.14) - depth * 0.38) % 1;
      c.globalAlpha = (0.12 + 0.55 * f) * (0.32 + light * 0.68);
      disc(
        c,
        w * (a + 0.009 * sin(f * 14 + t)),
        h * y,
        s * (0.38 + 1.7 * d ** 5),
      );
    }
    const shade = c.createRadialGradient(
      w * 0.48,
      h * 0.34,
      0,
      w * 0.48,
      h * 0.34,
      max(w, h) * 0.71,
    );
    shade.addColorStop(0, "#00051400");
    shade.addColorStop(1, "#000615d9");
    c.globalAlpha = 0.88;
    c.fillStyle = shade;
    c.fillRect(0, 0, w, h);
    for (let j = 0; j < 180; j++) {
      const [a, b, d, f] = particles[530 + j];
      const y =
        h * (1.27 - ((b + 2 + t * (0.18 + 0.34 * d) + depth * 0.45) % 1.55));
      const x =
        w * (a + 0.022 * sin(5 * t + f * 16) + 0.06 * (a - 0.5) * sin(t));
      const r = (2 + 18 * d ** 5) * s * (1 + 0.1 * sin(7 * t + f * 12));
      c.globalAlpha = (0.21 + 0.67 * f) * (1 - 0.8 * depth);
      c.drawImage(
        orb,
        x - r,
        y - r,
        2 * r,
        r * (1.77 + 0.18 * cos(f * 21 + 6 * t)),
      );
    }
    c.restore();
    if (t < 1.45) {
      c.save();
      c.fillStyle = "#eaffff";
      for (const [a, b, d, f] of particles) {
        const x = a * w,
          y = edge(x) + s * (b - 0.28) * (4 + 125 * d * d);
        c.globalAlpha = (1 - b) * (0.24 + f * 0.74);
        disc(c, x, y, s * (0.55 + f * f * 4.2));
      }
      c.restore();
    }
    c.fillStyle = "black";
    c.globalAlpha = ease(3.84, 4.86, t);
    c.fillRect(0, 0, w, h);
    c.globalAlpha = 1;
  };
}
export function Dive({ finish }: { finish: (completed: boolean) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const done = useRef(finish);
  done.current = finish;
  useEffect(() => {
    const canvas = ref.current!,
      c = canvas.getContext("2d");
    if (!c) {
      done.current(false);
      return;
    }
    let frame = 0,
      draw: ReturnType<typeof scene>;
    function size() {
      const scale = min(devicePixelRatio, 1800 / max(innerWidth, innerHeight));
      canvas.width = innerWidth * scale;
      canvas.height = innerHeight * scale;
      draw = scene(c!);
    }
    size();
    const start = performance.now();
    function tick(ms: number) {
      const t = (ms - start) / 1000;
      if (t >= 4.9) {
        done.current(true);
        return;
      }
      draw(t);
      frame = requestAnimationFrame(tick);
    }
    function skip(e: KeyboardEvent) {
      if (e.key === "Escape" || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        done.current(false);
      }
    }
    window.addEventListener("resize", size);
    window.addEventListener("keydown", skip);
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", size);
      window.removeEventListener("keydown", skip);
    };
  }, []);
  return (
    <canvas
      className="dive"
      ref={ref}
      aria-label="下潜中，点击或按 Esc 跳过"
      onClick={() => finish(false)}
    />
  );
}
