import iso from "isosurface";
import { knightPose } from "../apps/web/src/knight.ts";
import { surface } from "./shell.mjs";
import { writeFileSync, mkdirSync } from "node:fs";
const { parts, head } = knightPose(0.35, 0, 0);
const meshes = [],
  nodes = [],
  accessors = [],
  bufferViews = [],
  chunks = [];
const buffers = [{ byteLength: 0 }];
const colors = {
  ink: [0.009, 0.015, 0.034],
  cloth: [0.04, 0.065, 0.15],
  fold: [0.1, 0.145, 0.27],
  mask: [0.91, 0.94, 1],
  eyes: [0.001, 0.002, 0.006],
};
function store(data, index = false, bounds = {}) {
  const bytes = Buffer.from(data.buffer);
  chunks.push(bytes);
  const bufferView =
    bufferViews.push({
      buffer: 0,
      target: index ? 34963 : 34962,
      byteOffset: buffers[0].byteLength,
      byteLength: bytes.length,
    }) - 1;
  buffers[0].byteLength += bytes.length;
  return (
    accessors.push({
      bufferView,
      type: index ? "SCALAR" : "VEC3",
      count: data.length / (index ? 1 : 3),
      componentType: index ? 5125 : 5126,
      ...bounds,
    }) - 1
  );
}
const axes = [0, 1, 2];
function mesh(name, { positions: p, cells }, color, map) {
  const tint = p.flatMap(color);
  const verts = p.map(map);
  const normals = verts.map(() => [0, 0, 0]);
  let volume = 0;
  for (const tri of cells) {
    const [a, b, c] = tri.map((i) => verts[i]);
    const n = axes.map((i) => {
      const j = (i + 1) % 3,
        k = (i + 2) % 3;
      return (b[j] - a[j]) * (c[k] - a[k]) - (b[k] - a[k]) * (c[j] - a[j]);
    });
    for (const j of axes) {
      volume += n[j] * a[j];
      for (const i of tri) normals[i][j] += n[j];
    }
  }
  if (volume < 0) for (const tri of cells) tri.reverse();
  const bound = (fn) =>
    axes.map((i) => verts.reduce((v, x) => fn(v, x[i]), verts[0][i]));
  const attributes = {
    POSITION: store(new Float32Array(verts.flat()), false, {
      min: bound(Math.min),
      max: bound(Math.max),
    }),
    NORMAL: store(
      new Float32Array(
        normals.flatMap((n) => {
          const size = Math.hypot(...n);
          return size
            ? n.map((x) => (Math.sign(volume) * x) / size)
            : [0, 1, 0];
        }),
      ),
    ),
    COLOR_0: store(new Float32Array(tint)),
  };
  const indices = store(new Uint32Array(cells.flat()), true);
  nodes.push({ name, mesh: meshes.length, scale: [0.01, 0.01, 0.01] });
  meshes.push({ primitives: [{ attributes, indices, material: 0 }] });
}
mesh(
  "Mask",
  iso.surfaceNets([126, 139, 96], (...v) => surface(...v)[1], [
    [-1.4, -1.3, -1],
    [1.4, 1.75, 1],
  ]),
  (v) => (v[2] > 0 && surface(...v)[0] < 1.03 ? colors.eyes : colors.mask),
  (v) => v.map((x, i) => head[i] + 23 * (x - (i === 1 ? 0.2 : 0))),
);
function sweepMesh(name, group) {
  const balls = group.flatMap((g) => g.path);
  const min = axes.map((i) => Math.min(...balls.map((b) => b[i] - b[3])) - 4);
  const max = axes.map((i) => Math.max(...balls.map((b) => b[i] + b[3])) + 4);
  const field = (x, y, z) => {
    let d = 100;
    for (const { path } of group) {
      let near = 100;
      for (const [a, b, c, r] of path)
        near = Math.min(
          near,
          Math.sqrt((x - a) ** 2 + (y - b) ** 2 + (z - c) ** 2) - r,
        );
      d = Math.min(d, near) - Math.max(0, 3 - Math.abs(near - d)) ** 2 / 12;
    }
    return d;
  };
  mesh(
    name,
    iso.surfaceNets(
      axes.map((i) => Math.ceil((max[i] - min[i]) / 0.61)),
      field,
      [min, max],
    ),
    () => colors[group[0].material],
    (v) => v,
  );
}
sweepMesh(
  "Body",
  parts.filter((p) => p.material === "ink"),
);
parts
  .filter((p) => p.material !== "ink")
  .forEach((p, i) => sweepMesh("Cape " + i, [p]));
const doc = {
  asset: { version: "2.0" },
  scene: 0,
  scenes: [{ nodes: nodes.map((_, i) => i) }],
  nodes,
  meshes,
  buffers,
  accessors,
  bufferViews,
  materials: [
    { pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.78 } },
  ],
};
const json = JSON.stringify(doc);
const meta = Buffer.from(json.padEnd(Math.ceil(json.length / 4) * 4));
const bin = Buffer.concat(chunks);
const header = (...v) => Buffer.from(new Uint32Array(v).buffer);
mkdirSync("workspace", { recursive: true });
writeFileSync(
  "workspace/knight.glb",
  Buffer.concat([
    header(
      0x46546c67,
      2,
      28 + meta.length + bin.length,
      meta.length,
      0x4e4f534a,
    ),
    meta,
    header(bin.length, 0x004e4942),
    bin,
  ]),
);
