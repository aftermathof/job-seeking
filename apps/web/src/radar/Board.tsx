import { useEffect, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import {
  flow,
  boardLabels,
  boardStages,
  type BoardStage,
  type Vertex,
  type Edge,
} from "../../../flow";
import { navigate } from "../workbench";
import { useData } from "./api";
import "./radar.css";
const colors: Record<BoardStage, string> = {
  applied: "#2563eb",
  first: "#3986d8",
  second: "#1989a7",
  third: "#12857c",
  rejected: "#f97316",
  offer: "#16a34a",
};
const percent = (count: number, total: number) =>
  total ? ((100 * count) / total).toFixed(1) + "%" : "—";
function inspect(ids: number[]) {
  sessionStorage.setItem("seek:filter", JSON.stringify(ids));
  navigate(3);
}
const label = (g: Vertex | Edge) =>
  "from" in g
    ? boardLabels[g.from.stage] + " → " + boardLabels[g.to.stage]
    : boardLabels[g.stage];
function Chart({ columns, edges }: ReturnType<typeof flow>) {
  const [hover, set] = useState("");
  const total = columns[0]?.[0].ids.length ?? 0;
  if (!total)
    return (
      <div className="radar-empty">
        <h2>暂无投递</h2>
        <p>在进度雷达记录第一份投递后，这里会按勾选的结果绘制流向。</p>
      </div>
    );
  const vertices = columns.flat(),
    selected = [...vertices, ...edges].find((v) => v.key === hover);
  const scale = 175 / total;
  const bypass = new Map<string, number>();
  let headroom = 0;
  for (const edge of edges) {
    if (edge.to.depth <= edge.from.depth + 1) continue;
    const thickness = edge.ids.length * scale;
    bypass.set(edge.key, headroom + 8 + thickness / 2);
    headroom += thickness + 10;
  }
  const height =
    headroom +
    Math.max(300, Math.max(...columns.map((c) => c.length)) * 52 + 165);
  const width = Math.max(820, columns.length * 173);
  const pos = new Map<
    Vertex,
    { x: number; y: number; in: number; out: number }
  >();
  columns.forEach((col, i) => {
    let y =
      headroom +
      (height -
        headroom -
        col.reduce((n, v) => n + v.ids.length * scale, 0) -
        (col.length - 1) * 47) /
        2 +
      12;
    for (const v of col) {
      pos.set(v, {
        x: 15 + (i * (width - 152)) / Math.max(1, columns.length - 1),
        y,
        in: y,
        out: y,
      });
      y += v.ids.length * scale + 47;
    }
  });
  function events(g: Vertex | Edge) {
    const active =
      !selected ||
      selected === g ||
      ("from" in selected
        ? [selected.from, selected.to].includes(g as Vertex)
        : "from" in g && (g.from === selected || g.to === selected));
    return {
      tabIndex: 0,
      role: "button",
      "aria-label": label(g) + " " + g.ids.length + " 个岗位",
      opacity: active ? 1 : 0.19,
      onMouseEnter: () => set(g.key),
      onMouseLeave: () => set(""),
      onFocus: () => set(g.key),
      onBlur: () => set(""),
      onClick: () => inspect(g.ids),
      onKeyDown: (e: React.KeyboardEvent) => {
        if (["Enter", " "].includes(e.key)) {
          e.preventDefault();
          inspect(g.ids);
        }
      },
    };
  }
  return (
    <>
      <div className="flow-scroll">
        <svg
          width="100%"
          viewBox={`0 0 ${width} ${height}`}
          style={{ minWidth: width * 0.86 }}
          aria-label="按勾选结果绘制的投递流向"
        >
          <defs>
            {edges.map(({ from, to, key }, i) => (
              <linearGradient
                gradientUnits="userSpaceOnUse"
                x1={pos.get(from)!.x + 10}
                x2={pos.get(to)!.x}
                key={key}
                id={"flow" + i}
              >
                <stop stopColor={colors[from.stage]} />
                <stop offset="100%" stopColor={colors[to.stage]} />
              </linearGradient>
            ))}
          </defs>
          {edges.map((g, i) => {
            const a = pos.get(g.from)!,
              b = pos.get(g.to)!,
              thick = g.ids.length * scale;
            const x = a.x + 10,
              y = a.out + thick / 2,
              u = b.x,
              v = b.in + thick / 2,
              m = (x + u) / 2;
            a.out += thick;
            b.in += thick;
            const lane = bypass.get(g.key);
            const bend = ((width - 152) / (columns.length - 1)) * 0.72;
            const d =
              lane === undefined
                ? `M${x} ${y} C${m} ${y} ${m} ${v} ${u} ${v}`
                : `M${x} ${y} C${x + bend / 2} ${y} ${x + bend / 2} ${lane} ${x + bend} ${lane} H${u - bend} C${u - bend / 2} ${lane} ${u - bend / 2} ${v} ${u} ${v}`;
            return (
              <g key={g.key} {...events(g)} fill="none">
                <path
                  d={d}
                  stroke={"url(#flow" + i + ")"}
                  strokeWidth={Math.max(1, thick)}
                  opacity={hover === g.key ? 0.82 : 0.36}
                />
                <path
                  d={d}
                  stroke="transparent"
                  strokeWidth={Math.max(12, thick)}
                />
              </g>
            );
          })}
          {vertices.map((g) => {
            const { x, y } = pos.get(g)!;
            return (
              <g key={g.key} {...events(g)} transform={`translate(${x} ${y})`}>
                <rect
                  x="-5"
                  y="-30"
                  width="134"
                  height="38"
                  fill="transparent"
                />
                <rect
                  width="10"
                  height={Math.max(2, g.ids.length * scale)}
                  rx="2"
                  fill={colors[g.stage]}
                />
                <text
                  y="-10"
                  fontSize="14"
                  stroke="white"
                  strokeWidth="4"
                  paintOrder="stroke"
                  fill="#172030"
                >
                  {label(g)} · {g.ids.length}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <div className="radar-status">
        {selected ? (
          <>
            {label(selected)} · {selected.ids.length} 个岗位 ·{" "}
            {("from" in selected ? "转化率 " : "占总投递 ") +
              percent(
                selected.ids.length,
                "from" in selected ? selected.from.ids.length : total,
              )}
          </>
        ) : (
          "悬停查看转化率，点击节点或流带查看对应岗位。"
        )}
      </div>
    </>
  );
}
export function Board() {
  const { data, error } = useData(),
    rows = data?.rows ?? [];
  const chart = flow(rows);
  const metrics = boardStages.map(
    (s) => [boardLabels[s], chart.ids.get(s)!] as const,
  );
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent("seek:context", {
        detail: {
          counts: Object.fromEntries(metrics.map(([k, v]) => [k, v.length])),
        },
      }),
    );
  }, [data]);
  return (
    <div className="radar">
      <div className="radar-top">
        <div>
          <span className="radar-kicker">OFFER / OVERVIEW</span>
          <h1>Offer 看板<i className="module-title-en">Dashboard</i></h1>
        </div>
        <div className="radar-buttons">
          <button onClick={() => navigate(3)}>
            进度雷达
            <ArrowUpRight size={16} />
          </button>
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
      {data && (
        <>
          <div className="flow-metrics" aria-label="累计进度">
            {metrics.map(([title, items]) => (
              <button
                key={title}
                disabled={!items.length}
                onClick={() => inspect(items)}
              >
                {title}
                <strong>{items.length}</strong>
                <small>{percent(items.length, rows.length)}</small>
              </button>
            ))}
          </div>
          <section className="flow-sheet">
            <h2>投递流向</h2>
            <p>
              已投递包含进度雷达中的所有记录。面试轮次、已挂和 Offer
              仅按岗位展开区的「结果」统计，与当前进度无关。
            </p>
            {rows.length && !chart.edges.length ? (
              <div className="radar-empty">
                在进度雷达展开岗位，勾选结果后即可查看流向。
              </div>
            ) : (
              <Chart {...chart} />
            )}
          </section>
        </>
      )}
    </div>
  );
}
