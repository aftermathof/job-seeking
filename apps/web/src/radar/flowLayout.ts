import type { Edge, Vertex } from "../../../flow";

export const terminal = (v: Vertex) =>
  v.stage === "offer" || v.stage === "rejected";
type Point = { x: number; y: number };
type Position = Point & { height: number };

// Both sides use the same horizontal intervals. This keeps thick ribbons
// vertically proportional even around a tight bend.
function curve(points: Point[], offset: number) {
  let d = `M${points[0].x} ${points[0].y + offset}`;
  const reach = 0.39;
  // Only flatten the tangent at actual nodes. Keep a continuous slope
  // past the rounds that a long branch skips.
  const slopes = points.map((p, i) => {
    if (!i || i === points.length - 1) return 0;
    const prev = points[i - 1],
      next = points[i + 1];
    const slope = (next.y - prev.y) / (next.x - prev.x);
    // Keep each control point inside the clearance around the next round.
    const span = Math.max(Math.abs(p.x - prev.x), Math.abs(next.x - p.x));
    const limit = 12 / (reach * span);
    return Math.min(limit, Math.max(-limit, slope));
  });
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    const dx = (b.x - a.x) * reach;
    d += ` C${a.x + dx} ${a.y + offset + slopes[i - 1] * dx} ${b.x - dx} ${b.y + offset - slopes[i] * dx} ${b.x} ${b.y + offset}`;
  }
  return d;
}

export function flowLayout(columns: Vertex[][], edges: Edge[]) {
  const total = columns[0][0].ids.length;
  const unit = 180 / total;
  const positions = new Map<Vertex, Position>();
  const last = columns.length - 1;
  const x = (i: number) =>
    last === 4 ? [41, 277, 523, 745, 1012][i] : 41 + (971 * i) / last;
  const upper = Array(columns.length).fill(0) as number[];
  const lower = Array(columns.length).fill(401) as number[];
  const routes = new Map<Edge, Point[]>();
  const heights = new Map<Vertex, number>();
  const outgoing = new Map<Vertex, Edge[]>();
  // Keep a visible sweep even when the only result is a direct exit.
  const spine = [209, 160, 193, 168];
  if (edges.length === 1 && terminal(edges[0].to)) {
    spine[0] = edges[0].to.stage === "offer" ? 230 : 160;
  }

  // Reserve a visible sliver for rare outcomes, and carry that extra width
  // back to the previous rounds so incoming and outgoing edges still fit.
  for (const node of columns.flat().reverse()) {
    const children = edges.filter((e) => e.from === node);
    outgoing.set(node, children);
    let height = node.ids.length * unit;
    for (const e of children) {
      height +=
        (terminal(e.to)
          ? Math.max(2, e.ids.length * unit)
          : heights.get(e.to)!) -
        e.ids.length * unit;
    }
    heights.set(node, Math.max(2, height));
  }
  const width = (e: Edge) =>
    terminal(e.to) ? Math.max(2, e.ids.length * unit) : heights.get(e.to)!;

  for (const end of columns[last].filter(terminal)) {
    const win = end.stage === "offer";
    const sign = win ? 1 : -1;
    const incoming = edges
      .filter((e) => e.to === end)
      .sort((a, b) => a.from.depth - b.from.depth);
    const height = incoming.reduce((sum, e) => sum + width(e), 0);
    let rim = win ? 53 : 321;
    positions.set(end, { x: x(last), y: rim + (sign * height) / 2, height });

    // Earlier exits wrap around later rounds on the outside. Keep room for
    // the labels between the upper (Offer) and lower (rejected) branches.
    const bends = win
      ? [[34, 42, 30], [22, 15], [-28]]
      : [[18, 47, 33], [7, 8], [-22]];
    for (const e of incoming) {
      const start = e.from.depth;
      const h = width(e);
      const points: Point[] = [];
      for (let i = start + 1; i < last; i++) {
        const bend = bends[start][i - start - 1];
        const outer = rim - sign * bend;
        if (win) upper[i] = Math.max(upper[i], outer + h);
        else lower[i] = Math.min(lower[i], outer - h);
        points.push({ x: x(i), y: outer + (sign * h) / 2 });
      }
      points.push({ x: x(last), y: rim + (sign * h) / 2 });
      routes.set(e, points);
      rim += sign * h;
    }
  }

  for (const node of columns.flat().filter((v) => !terminal(v))) {
    const i = node.depth;
    const height = heights.get(node)!;
    const min = upper[i] + 54 + height / 2;
    const max = lower[i] - 14 - height / 2;
    let y = Math.max(min, Math.min(max, spine[i]));
    // Dense results can squeeze the last round. Move the bypasses apart
    // together, preserving their respective order and widths.
    if (min > max) {
      y = (min + max) / 2;
      for (const [edge, points] of routes) {
        const point = points[i - edge.from.depth - 1];
        if (point) point.y += edge.to.stage === "offer" ? y - min : y - max;
      }
    }
    positions.set(node, { x: x(i), y, height });
  }

  const ribbons = edges.map((edge) => {
    const from = positions.get(edge.from)!;
    const to = positions.get(edge.to)!;
    const h = width(edge);
    const offer = outgoing.get(edge.from)!.find((e) => e.to.stage === "offer");
    const top = from.y - from.height / 2;
    const y =
      edge.to.stage === "rejected"
        ? from.y + (from.height - h) / 2
        : top + h / 2 + (offer && offer !== edge ? width(offer) : 0);
    const points = [{ x: from.x, y }, ...(routes.get(edge) ?? [to])];
    const reverse = [...points].reverse();
    const outline =
      curve(points, -h / 2) +
      " " +
      curve(reverse, h / 2).replace("M", "L") +
      " Z";
    return { edge, outline, center: curve(points, 0), width: h };
  });
  return { positions, ribbons };
}
