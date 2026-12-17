import { oceanTime, swell } from "./swell";
import { makeCourse } from "./course";
import { useEffect, useRef } from "react";
import { Swimmer } from "./swimmer";
type Point = { x: number; y: number };

function sail(
  ctx: CanvasRenderingContext2D,
  t: number,
  x: number,
  y: number,
  k: number,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  function shape(
    path: string,
    fill: string | CanvasGradient,
    outline = "#173645",
    width = 0.6,
  ) {
    const p = new Path2D(path);
    ctx.fillStyle = fill;
    ctx.fill(p);
    ctx.strokeStyle = outline;
    ctx.lineWidth = width;
    ctx.stroke(p);
  }
  const cloth = ctx.createLinearGradient(-17, -14, 18, -23);
  for (const [x, tone] of [
    [0, "#cae0ea"],
    [0.21, "#fffde8"],
    [0.36, "#849bb1"],
    [0.48, "#ffefd3"],
    [0.64, "#fffef6"],
    [1, "#c7d5d9"],
  ] as const)
    cloth.addColorStop(x, tone);
  const shade = ctx.createLinearGradient(0, -7, 0, 2);
  shade.addColorStop(0, "#ffe6ba");
  shade.addColorStop(0.27, "#be6329");
  shade.addColorStop(1, "#451e16");
  shape("M-26 0Q0 -4 25 1Q8 9 -22 4Z", "#03384c87", "transparent");
  for (let i = 0; i < 12; i++) {
    const x = Math.sin(i * 2 + t * 3) * 5;
    ctx.fillStyle = "rgba(225,250,255," + (0.34 - 0.025 * i) + ")";
    ctx.fillRect(x - 11 + i * 0.6, 2 + i * 1.4, 22 - i, 0.95);
  }
  ctx.rotate(0.045 * Math.sin(t * 4) - 0.045);
  shape("M-5 -44V-5", "#593620", "#583b2b", 1);
  shape("M-4 -39Q1 -27 20 -9Q9 -11 -4 -10Q0 -21 -4 -39Z", cloth);
  shape("M-6 -40Q-20 -26 -20 -11Q-14 -10 -7 -11Z", cloth);
  shape(
    "M-6 -34L-18 -13M-2 -32Q5 -19 13 -11M-2 -12Q5 -14 11 -13",
    "transparent",
    "#826e5955",
    0.55,
  );
  shape("M-5 -44Q-12 -45 -19 -41Q-11 -43 -5 -37Z", "#ff781c");
  shape("M-16 -6L-11 -10H3L9 -7Z", "#fff2cf");
  shape("M-23 -7Q-4 -4 24 -8Q17 1 10 1H-15Z", shade);
  shape("M-21 -5Q-4 -3 20 -6", "transparent", "#ffde95", 1);
  shape("M-28 2Q-18 0 -13 2T8 2Q19 3 26 -2", "transparent", "#dcffff", 1.7);
  ctx.restore();
}

function route(
  ctx: CanvasRenderingContext2D,
  course: ReturnType<typeof makeCourse>,
  time: number,
  unit: number,
  still: boolean,
) {
  const { at, rays, length, speed } = course;
  const lead = 0.57;
  const duration = length / speed + lead;
  const t = time % (duration + 0.65);
  const distance = still ? length * 0.12 : Math.max(0, (t - lead) * speed);
  ctx.save();
  ctx.lineCap = "round";
  ctx.globalAlpha = still
    ? 1
    : Math.min(1, (duration + 0.65 - t) / 0.65, t / 0.25);
  for (const { a, b, start } of rays) {
    const progress = still
      ? 1
      : Math.min(1, Math.max(0, (t - start / speed) / lead));
    if (!progress) continue;
    const end = {
      x: a.x + (b.x - a.x) * progress,
      y: a.y + (b.y - a.y) * progress,
    };
    const active = distance <= start + Math.hypot(a.x - b.x, a.y - b.y);
    // A bright central filament with progressively wider translucent falloff.
    const gold = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
    gold.addColorStop(0, "#fff1ac55");
    gold.addColorStop(0.22, "#fff2a3c9");
    gold.addColorStop(0.5, "#fff6b2ed");
    gold.addColorStop(0.78, "#fff2a3c9");
    gold.addColorStop(1, "#fff3b06b");
    ctx.save();
    if (!active && !still) ctx.globalAlpha *= 0.42;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(end.x, end.y);
    for (const [width, color] of [
      [21, "#fff6c108"],
      [14, "#fff6ba11"],
      [9, "#fff7b420"],
      [5, "#fff2ab38"],
      [1.9, gold],
    ] as const) {
      ctx.lineWidth = width * unit;
      ctx.strokeStyle = color;
      ctx.stroke();
    }
    if (progress < 1) {
      const r = 14 * unit;
      const flare = ctx.createRadialGradient(end.x, end.y, 0, end.x, end.y, r);
      flare.addColorStop(0, "#fffdd5");
      flare.addColorStop(0.23, "#fff4adba");
      flare.addColorStop(1, "#fff9b900");
      ctx.fillStyle = flare;
      ctx.fillRect(end.x - r, end.y - r, 2 * r, 2 * r);
    }
    ctx.restore();
  }
  const boat = at(distance);

  const alpha = ctx.globalAlpha;
  // Every ripple stays at the point the keel passed, even at a turn.
  for (let i = 0; i < 10; i++) {
    const age = (i / 10 + time * 0.55) % 1,
      d = distance - (age * speed) / 0.55;
    if (d < 1) continue;
    const p = at(d),
      r = (11 + 32 * age) * unit;
    ctx.lineWidth = (1.8 - age) * unit;
    ctx.globalAlpha = alpha * (1 - age) ** 1.6 * 0.62;
    ctx.strokeStyle = "#c4f6ff";
    for (const angle of [0.22, Math.PI + 0.25]) {
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + 2 * unit, r, r * 0.44, -0.09, angle, angle + 1.85);
      ctx.stroke();
    }
  }
  for (let i = 0; i < 430; i++) {
    const age = (i * 0.618034 + time * 0.56) % 1;
    const d = distance - (speed / 0.56) * age;
    if (d < 1) continue;
    const p = at(d);
    const side = (i % 2 ? 1 : -1) * (i % 5 === 0 ? 0.35 : 1);
    const width = side * (3 + 28 * age + Math.sin(i * 32.71) * (2 + age * 6));
    const x = p.x + unit * (Math.cos(i * 3.11) * 4 - 5);
    const y = p.y + unit * (width + 2 * Math.sin(i + time * 3) + 2);
    ctx.globalAlpha = alpha * (1 - age) ** 1.45;
    ctx.fillStyle = i % 3 ? "#e8ffff" : "#89e1ed";
    ctx.beginPath();
    ctx.ellipse(
      x,
      y,
      unit * (2.7 + 1.7 * Math.sin(i)),
      unit * (1.4 + 0.75 * Math.cos(i)),
      0.13 * side,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  ctx.globalAlpha = alpha;
  const wave = swell(
    boat.x / ctx.canvas.clientWidth,
    boat.y / ctx.canvas.clientHeight,
    still ? 0 : oceanTime(performance.now()),
  );
  const hullY = boat.y - 1.5 * wave * unit;
  sail(ctx, time, boat.x, hullY, unit);
  for (let i = 0; i < 84; i++) {
    const age = (i * 0.618 + time * 1.7) % 1;
    const side = i % 2 ? 1 : -1;
    const x = boat.x + unit * (21 - age * 36 + 4 * Math.sin(i * 7));
    const y =
      hullY +
      unit *
        (side * (2 + age * 8) - age * (1 - age) * (10 + 18 * Math.sin(i * 14)));
    ctx.globalAlpha = alpha * (1 - age) * 0.95;
    ctx.fillStyle = "#e5ffff";
    ctx.beginPath();
    ctx.arc(x, y, unit * (1.3 + 0.85 * Math.sin(i)), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
export function Voyage() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!,
      ctx = canvas.getContext("2d")!,
      sea = canvas.parentElement!;
    const islands = Array.from(sea.querySelectorAll<HTMLElement>(".island"));
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const swimmer = new Swimmer();
    let course: ReturnType<typeof makeCourse>,
      unit = 1;
    let w = 0,
      h = 0,
      frame = 0,
      last = 0,
      time = 0,
      ports: Point[] = [],
      still = false;
    function draw(now: number) {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      last = now;
      time += dt;
      ctx.clearRect(0, 0, w, h);
      swimmer.draw(ctx, time, dt, still);
      route(ctx, course, time, unit, still);
      if (!still) frame = requestAnimationFrame(draw);
    }
    function reset() {
      cancelAnimationFrame(frame);
      last = 0;
      w = sea.clientWidth;
      h = sea.clientHeight;
      if (!w || !h || document.hidden) return;
      still = reduced.matches;
      const dpr = Math.min(2, devicePixelRatio);
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ports = islands.map((el) => ({
        x: el.offsetLeft,
        y: el.offsetTop - el.offsetHeight / 2 + el.offsetWidth * 0.76,
      }));
      course = makeCourse(
        islands.map((el) => {
          const rect = el.getBoundingClientRect(),
            seaRect = sea.getBoundingClientRect();
          const label = el.querySelector("strong")!.getBoundingClientRect();
          return {
            left: Math.min(rect.left, label.left) - seaRect.left,
            right: Math.max(rect.right, label.right) - seaRect.left,
            top: Math.min(rect.top - 6, label.top) - seaRect.top,
            bottom: Math.max(rect.bottom, label.bottom) - seaRect.top,
          };
        }),
        w,
        h,
      );
      unit = course.unit;
      swimmer.fit(w, h, ports, islands[0].offsetWidth);
      draw(performance.now());
    }
    function steer(e: PointerEvent) {
      if (still || e.pointerType === "touch") return;
      const bounds = sea.getBoundingClientRect();
      swimmer.aim(e.clientX - bounds.left, e.clientY - bounds.top);
    }
    const ro = new ResizeObserver(reset);
    ro.observe(sea);
    islands.forEach((i) => ro.observe(i));
    sea.addEventListener("pointermove", steer, { passive: true });
    reduced.addEventListener("change", reset);
    document.addEventListener("visibilitychange", reset);
    swimmer.mask.onload = reset;
    reset();
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();

      swimmer.mask.onload = null;
      sea.removeEventListener("pointermove", steer);
      reduced.removeEventListener("change", reset);
      document.removeEventListener("visibilitychange", reset);
    };
  }, []);
  return (
    <canvas
      className="voyage"
      aria-label="空洞骑士跟随鼠标游泳，帆船沿航线依次经过五座岛"
      ref={ref}
    />
  );
}
