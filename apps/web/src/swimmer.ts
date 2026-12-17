import { Figure } from "./figure.ts";
import { knightPose } from "./knight.ts";
const { sin, cos, PI, abs, min, max, hypot, atan2 } = Math;
const TAU = 2 * PI;
const clamp = (x: number, a: number, b: number) => max(a, min(b, x));
type Point = { x: number; y: number };
type Spray = Point & {
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  size: number;
};
type Ctx = CanvasRenderingContext2D;

function oval(
  c: Ctx,
  x: number,
  y: number,
  rx: number,
  ry: number,
  color: string | CanvasGradient,
) {
  c.fillStyle = color;
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, TAU);
  c.fill();
}
function bead(c: Ctx, x: number, y: number, r: number) {
  oval(c, x + 0.22 * r, y + 0.3 * r, r, r * 1.26, "#14456977");
  oval(c, x, y, r, r * 1.22, "#83d6ff80");
  oval(c, x - 0.28 * r, y - 0.44 * r, 0.46 * r, 0.41 * r, "#fff");
  oval(c, x + 0.1 * r, y + 0.75 * r, 0.56 * r, 0.28 * r, "#daffff");
}

export class Swimmer {
  mask = new Image();
  private figure = new Figure();
  private width = 0;
  private height = 0;
  private size = 1;
  private pos = { x: 0, y: 0 };
  private target: Point | null = null;
  private yaw = 0.54;
  private drag = 0.54;
  private speed = 0;
  private stroke = 0;
  private coast: Point[] = [];
  private waypoints: Point[] = [];
  private land = 0;
  private drops: Spray[] = [];
  private ripples: (Point & { age: number; r: number })[] = [];
  constructor() {
    this.mask.src = "/mask.webp";
  }
  fit(w: number, h: number, ports: Point[], land: number) {
    this.size = clamp(min(w / 1220, h / 600), 0.56, 1.24);
    this.coast = ports;
    this.land = land;
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.pos = { x: w * 0.54, y: h * 0.77 };
    this.target = null;
    this.waypoints = [];
    this.speed = 0;
    this.drops = [];
    this.ripples = [];
  }
  aim(x: number, y: number) {
    const k = this.size;
    x = clamp(x, 40 * k, this.width - 40 * k);
    y = clamp(y, 72 * k, this.height - 39 * k);
    const radius = this.land * 0.43 + 23 * k;
    const rocks = this.coast.map((p) => ({
      x: p.x,
      y: p.y - this.land * 0.2 + 19 * k,
    }));
    // Plan only on pointer changes. A chord between neighbouring guide points
    // stays outside the shore, even when a turn begins a few pixels early.
    const dist = (a: Point, b: Point) => hypot(a.x - b.x, a.y - b.y);
    const wet = (p: Point) =>
      p.x >= 32 * k &&
      p.x <= this.width - 32 * k &&
      p.y >= 60 * k &&
      p.y <= this.height - 38 * k &&
      rocks.every((o) => dist(p, o) >= radius);
    const guides = rocks
      .flatMap((o) =>
        Array.from({ length: 12 }, (_, j) => {
          const angle = (j * TAU) / 12,
            r = radius * 1.075 + 4;
          return { x: o.x + r * sin(angle), y: o.y + r * cos(angle) };
        }),
      )
      .filter(wet);
    let goal = { x, y };
    if (!wet(goal) && guides.length)
      goal = guides.reduce((a, b) => (dist(a, goal) < dist(b, goal) ? a : b));
    if (this.target && dist(goal, this.target) < 2) return;
    this.target = goal;
    this.waypoints = [];
    function clear(a: Point, b: Point) {
      const dx = b.x - a.x,
        dy = b.y - a.y;
      return rocks.every((o) => {
        const t = clamp(
          ((o.x - a.x) * dx + (o.y - a.y) * dy) / (dx * dx + dy * dy || 1),
          0,
          1,
        );
        return (
          hypot(o.x - a.x - dx * t, o.y - a.y - dy * t) >=
          min(radius, dist(a, o)) - 0.1
        );
      });
    }
    if (clear(this.pos, goal)) return;
    const nodes = [this.pos, goal, ...guides],
      cost = nodes.map(() => Infinity),
      prev = nodes.map(() => -1);
    const pending = new Set(nodes.map((_, i) => i));
    cost[0] = 0;
    while (pending.size) {
      let i = -1;
      for (const j of pending) if (i < 0 || cost[j] < cost[i]) i = j;
      if (i === 1 || !Number.isFinite(cost[i])) break;
      pending.delete(i);
      for (const j of pending) {
        const length = cost[i] + dist(nodes[i], nodes[j]);
        if (length < cost[j] && clear(nodes[i], nodes[j])) {
          cost[j] = length;
          prev[j] = i;
        }
      }
    }
    for (let i = prev[1]; i > 0; i = prev[i]) this.waypoints.unshift(nodes[i]);
  }
  private move(t: number, dt: number) {
    const k = this.size;
    const goal = this.waypoints[0] ??
      this.target ?? {
        x: this.width * (0.55 + 0.085 * sin(t * 0.31)),
        y: this.height * (0.78 + 0.047 * sin(t * 0.45)),
      };
    const dx = goal.x - this.pos.x,
      dy = goal.y - this.pos.y,
      d = hypot(dx, dy);
    const resting = d < 1 && !this.waypoints.length;
    const diff = (resting ? 0.14 : atan2(dx, dy)) - this.yaw;
    const turn = atan2(sin(diff), cos(diff));
    if (d > 1.5 || resting)
      this.yaw += clamp(
        turn * (1 - Math.exp(-6 * dt)),
        -(resting ? 1.2 : 2.55) * dt,
        (resting ? 1.2 : 2.55) * dt,
      );
    this.drag +=
      atan2(sin(this.yaw - this.drag), cos(this.yaw - this.drag)) *
      (1 - Math.exp(-6 * dt));
    if (this.waypoints.length && d < 14 * k) this.waypoints.shift();
    const desired =
      min(105 * k, d * 1.95 + (this.waypoints.length ? 48 * k : 0)) *
      max(0, cos(turn));
    this.speed += (desired - this.speed) * (1 - Math.exp(-5.3 * dt));
    const travel =
      d < 1
        ? 0
        : min(
            d,
            this.speed *
              dt *
              (1 - 0.07 * cos(this.stroke * 2)) *
              max(0, cos(turn)),
          );
    this.pos.x = clamp(
      this.pos.x + travel * sin(this.yaw),
      32 * k,
      this.width - 32 * k,
    );
    this.pos.y = clamp(
      this.pos.y + travel * cos(this.yaw),
      60 * k,
      this.height - 38 * k,
    );
    const prev = this.stroke;
    this.stroke += dt * (1.12 + (this.speed * 0.026) / k);
    return prev;
  }
  private splash(p: Point, count: number, intensity: number) {
    const k = this.size;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU,
        energy = (0.35 + Math.random()) * intensity * k;
      this.drops.push({
        ...p,
        z: 0,
        vx: cos(a) * energy,
        vy: sin(a) * energy * 0.54,
        vz: energy * (1 + Math.random()),
        life: 1,
        size: (0.55 + Math.random() * 1.52) * k,
      });
    }
    if (count > 4) this.ripples.push({ ...p, r: 2 * k, age: 0 });
  }
  private water(c: Ctx, dt: number) {
    const k = this.size;
    for (const w of this.ripples) {
      w.age += dt;
      w.r += dt * k * (63 - 38 * w.age);
      c.strokeStyle = "rgba(204,253,255," + max(0, 0.87 * (1 - w.age)) + ")";
      c.lineWidth = 1.5 * k;
      c.beginPath();
      c.ellipse(w.x, w.y, w.r, w.r * 0.34, 0, 0.2, PI * 0.84);
      c.moveTo(w.x - w.r, w.y);
      c.ellipse(w.x, w.y, w.r, w.r * 0.34, 0, PI, PI * 1.72);
      c.stroke();
    }
    this.ripples = this.ripples.filter((w) => w.age < 1);
    for (const p of this.drops) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vz -= 480 * k * dt;
      p.z += dt * p.vz;
      if (p.z < 0) {
        p.z = 0;
        if (p.life === 1 && p.size > 1.67 * k)
          this.ripples.push({ x: p.x, y: p.y, r: 1.2 * k, age: 0.5 });
        p.vx *= 0.9;
        p.vy *= 0.9;
        p.life -= dt * 1.45;
      }
    }
    this.drops = this.drops.filter((p) => p.life > 0);
  }
  draw(c: Ctx, t: number, dt: number, still: boolean) {
    if (!this.mask.naturalWidth) return;
    if (still) {
      t = 0;
      dt = 0;
      this.pos = { x: this.width * 0.54, y: this.height * 0.77 };
      this.yaw = this.drag = 0.54;
      this.target = null;
      this.waypoints = [];
      this.speed = 0;
      this.stroke = 0;
      this.drops = [];
      this.ripples = [];
    }
    const prev = this.move(t, dt);
    const k = this.size,
      { x, y } = this.pos,
      a = this.yaw,
      b =
        this.drag +
        (0.12 + 0.56 * min(1, this.speed / (96 * k))) * cos(this.drag),
      phase = this.stroke;

    const effort = min(1, this.speed / (96 * k));
    const turn = sin(a - this.drag);
    const pose = knightPose(phase, effort, turn);
    // Continuous aeration between the larger impacts: each fleck is left
    // behind in world space and dissipates independently of the swimmer.
    if (effort > 0.25 && Math.floor(phase * 10) !== Math.floor(prev * 10)) {
      for (const side of [-1, 1]) {
        const lateral = side * (7 + Math.random() * 7) * k;
        const tail = (17 + Math.random() * 15) * k;
        this.drops.push({
          x: x - tail * sin(b) + lateral * cos(b),
          y: y - 0.76 * (tail * cos(b) + lateral * sin(b)) + 5 * k,
          vx: side * 14 * cos(b) * k,
          vy: -side * 9 * sin(b) * k,
          vz: 10 * k,
          z: 0,
          life: effort * (0.45 + Math.random() * 0.53),
          size: (0.7 + Math.random() * 1.1) * k,
        });
      }
    }
    this.water(c, dt);
    const shade = c.createRadialGradient(x, y, 0, x, y, 45 * k);
    shade.addColorStop(0, "#00233fb8");
    shade.addColorStop(1, "#00385100");
    oval(c, x + 3 * k, y + 4 * k, 45 * k, 16 * k, shade);
    const project = this.figure.paint(c, pose, b, x, y, k);
    const face = project(pose.head);
    face.y -= k * (2 + effort * 8);
    const bow = { x: face.x, y: y + effort * (face.y - y + 26 * k) };
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      if (
        side * sin(phase * 3 - 0.8) > 0.36 &&
        side * sin(prev * 3 - 0.8) <= 0.36 &&
        effort > 0.25
      )
        this.splash(project(pose.feet[i]), 12, 21 + effort * 36);
      const offset = i === 0 ? 0.5 : 0;
      if (
        Math.floor(prev / TAU + offset) !== Math.floor(phase / TAU + offset)
      ) {
        const tip = project(pose.hands[i]);
        this.splash(
          { ...tip, y: tip.y - 4 * k },
          9 + Math.round(effort * 24),
          32 + effort * 57,
        );
      }
    }
    const head = a - 0.33 * sin(a) + 0.09 * sin(phase);
    const index = ((Math.round((head / TAU) * 64) % 64) + 64) % 64;
    c.save();
    c.translate(face.x, face.y);
    c.rotate(0.09 * sin(phase) + 0.085 * sin(a));
    c.scale(0.94 * k, 0.94 * k);
    c.drawImage(
      this.mask,
      (index % 8) * 160,
      Math.floor(index / 8) * 160,
      160,
      160,
      -37,
      -37,
      74,
      74,
    );
    // Beads move with the curved mask and slide down under gravity.
    for (const [longitude, lat, r] of [
      [-0.88, -6, 1.55],
      [0.21, -11, 1.1],
      [1.13, 4, 1.4],
      [-0.09, 9, 0.95],
      [2.55, 3, 1.5],
      [-2.87, -6, 1.2],
      [-1.88, 5, 1.3],
    ]) {
      const theta = head + longitude;
      if (cos(theta) > 0.25)
        bead(
          c,
          sin(theta) * 19,
          lat + 7 + ((t * 0.58 + longitude + 4) % 1) ** 4 * 8,
          r,
        );
    }
    c.restore();

    // A translucent bow wave occludes the chin. Foam separates and runs
    // outward on either side rather than following the mask like an outline.
    c.save();
    c.translate(bow.x - x, bow.y - y + 2 * k);
    const water = c.createLinearGradient(x, y - 7 * k, x, y + 7 * k);
    water.addColorStop(0, "#58dbe400");
    water.addColorStop(0.48, "#43b3d999");
    water.addColorStop(1, "#1385af00");
    oval(c, x, y, 26 * k, 7 * k, water);
    for (const side of [-1, 1]) {
      for (let j = 0; j < 32; j++) {
        const u = (j * 0.618 + phase * 0.105) % 1;
        const dx = side * (u * 32 + sin(j * 92.7) * 2);
        const v = sin(j * 23.13);
        const dy =
          1.1 -
          sin(phase * 2) * 0.36 -
          u * u * 4.5 +
          sin(u * 9 + phase * 2) * 1.4 +
          v * (1.9 + u * 3.6);
        const r = 0.6 + 0.5 * cos(j * 2.117) + effort * 0.32;
        c.globalAlpha = (0.39 + 0.32 * sin(j * 12.41)) * (1 - u ** 4);
        oval(
          c,
          x + dx * k,
          y + dy * k,
          k * r * 2.1,
          k * r,
          j % 4 ? "#f3ffff" : "#77e1f6",
        );
      }
    }
    c.restore();
    for (const p of this.drops) {
      if (p.z > 1 && p.size > k * 1.3) bead(c, p.x, p.y - p.z, p.size);
      else if (p.z > 0) {
        c.beginPath();
        c.moveTo(p.x, p.y - p.z);
        c.lineTo(p.x - p.vx * 0.024, p.y - p.z + (p.vz - p.vy) * 0.024);
        c.lineWidth = p.size * 1.25;
        c.strokeStyle = "#e6ffffdc";
        c.stroke();
      } else
        oval(
          c,
          p.x,
          p.y - p.z,
          p.size * 1.95,
          p.size * 0.8,
          "rgba(236,255,255," + p.life + ")",
        );
    }
  }
}
