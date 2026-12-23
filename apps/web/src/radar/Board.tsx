import { useEffect, useMemo, useState } from "react";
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
import { flowLayout, terminal } from "./flowLayout";
import "./radar.css";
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
const palette: Record<BoardStage, [string, string]> = {
  applied: ["#7299d5", "#c9dbf7"],
  first: ["#6697ca", "#bad7ed"],
  second: ["#5994ad", "#b5d9e2"],
  third: ["#518f9e", "#acd5da"],
  rejected: ["#ce885e", "#f1c39e"],
  offer: ["#51a881", "#a9dbc5"],
};
type Summary = ReturnType<typeof flow>;
function Details({ ids, edges }: Summary) {
  function cell(name: string, items: number[]) {
    return items.length ? (
      <button
        aria-label={name + " " + items.length + " 个岗位"}
        onClick={() => inspect(items)}
      >
        {items.length}
      </button>
    ) : (
      0
    );
  }
  return (
    <div className="flow-scroll">
      <table className="flow-breakdown">
        <thead>
          <tr>
            {[
              "阶段",
              "到达岗位",
              "进入下一轮",
              "拿到 Offer",
              "已挂",
              "暂无后续结果",
              "下一轮占比",
            ].map((s) => (
              <th key={s}>{s}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {boardStages.slice(0, 4).map((stage) => {
            const title = stage === "applied" ? "简历筛选" : boardLabels[stage];
            const items = ids.get(stage)!;
            const paths = edges.filter((e) => e.from.stage === stage);
            const next = paths.find((e) => !terminal(e.to))?.ids ?? [];
            const moved = new Set(paths.flatMap((e) => e.ids));
            return (
              <tr key={stage}>
                <th scope="row">{title}</th>
                <td>{cell(title, items)}</td>
                <td>
                  {stage === "third" ? "—" : cell(title + "进入下一轮", next)}
                </td>
                <td>
                  {cell(
                    title + "拿到 Offer",
                    paths.find((e) => e.to.stage === "offer")?.ids ?? [],
                  )}
                </td>
                <td>
                  {cell(
                    title + "已挂",
                    paths.find((e) => e.to.stage === "rejected")?.ids ?? [],
                  )}
                </td>
                <td>
                  {cell(
                    title + "暂无后续结果",
                    items.filter((id) => !moved.has(id)),
                  )}
                </td>
                <td>
                  {stage === "third" ? "—" : percent(next.length, items.length)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Chart({ columns, edges }: Summary) {
  const [hover, set] = useState("");
  const vertices = columns.flat();
  const total = vertices[0].ids.length;
  const extra = Math.max(0, String(total).length - 2) * 25;
  const { positions, ribbons } = useMemo(
    () => flowLayout(columns, edges),
    [columns, edges],
  );
  const selected = [...vertices, ...edges].find((v) => v.key === hover);
  const activeIds = selected && new Set(selected.ids);
  function events(group: Vertex | Edge) {
    const activate = () => set(group.key);
    return {
      tabIndex: 0,
      role: "button",
      "aria-label": label(group) + " " + group.ids.length + " 个岗位",
      opacity:
        !activeIds || group.ids.some((id) => activeIds.has(id)) ? 1 : 0.14,
      onMouseEnter: activate,
      onMouseLeave: () => set(""),
      onFocus: activate,
      onBlur: () => set(""),
      onClick: () => inspect(group.ids),
      onKeyDown: (e: React.KeyboardEvent) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          inspect(group.ids);
        }
      },
    };
  }
  return (
    <>
      <div className="flow-scroll">
        <svg
          className="flow-graph"
          viewBox={`0 0 ${1152 + extra} 401`}
          aria-label="按勾选结果绘制的投递流向"
        >
          <defs>
            {edges.map(({ from, to, key }) => (
              <linearGradient
                gradientUnits="userSpaceOnUse"
                x1={positions.get(from)!.x}
                x2={positions.get(to)!.x}
                key={key}
                id={"flow-" + from.stage + "-" + to.stage}
              >
                <stop
                  stopColor={
                    to.stage === "offer"
                      ? "#d5eee2"
                      : to.stage === "rejected"
                        ? "#fae1ca"
                        : palette[from.stage][1]
                  }
                />
                <stop offset="100%" stopColor={palette[to.stage][1]} />
              </linearGradient>
            ))}
          </defs>
          {ribbons.map(({ edge, center, width, outline }) => (
            <g key={edge.key} {...events(edge)} className="flow-link">
              <path
                d={outline}
                fill={`url(#flow-${edge.from.stage}-${edge.to.stage})`}
              />
              <path d={center} className="flow-trace" fill="none" />
              {width < 26 && (
                <path
                  d={center}
                  fill="none"
                  stroke="transparent"
                  strokeWidth="26"
                />
              )}
            </g>
          ))}
          {vertices.map((node) => {
            const { x, y, height } = positions.get(node)!;
            const top = -height / 2;
            const count = node.ids.length;
            const earlyOffer = edges.some(
              (e) => e.from === node && e.to.stage === "offer",
            );
            const labelX = earlyOffer ? (node.depth ? -25 : -33) : -4;
            return (
              <g
                key={node.key}
                {...events(node)}
                transform={`translate(${x} ${y})`}
                className={"flow-node flow-" + node.stage}
              >
                <rect
                  x="-17"
                  y={top - 6}
                  width="34"
                  height={height + 12}
                  fill="transparent"
                />
                <rect
                  x="-4"
                  y={top - 3}
                  width="8"
                  height={height + 6}
                  rx="4"
                  fill={palette[node.stage][0]}
                />
                {terminal(node) ? (
                  <>
                    <rect
                      x="-10"
                      y="-43"
                      width={148 + extra}
                      height="90"
                      fill="transparent"
                    />
                    <text x="22" y="-6" className="flow-result">
                      {label(node)}
                    </text>
                    <text x="21" y="34" className="flow-total">
                      {count}
                      <tspan dx="10" className="flow-rate">
                        {percent(count, total)}
                      </tspan>
                    </text>
                  </>
                ) : (
                  <>
                    <rect
                      x={labelX - 8}
                      y={top - 47}
                      width="126"
                      height="46"
                      fill="transparent"
                    />
                    <text x={labelX} y={top - (earlyOffer ? 23 : 18)}>
                      {label(node)}
                      <tspan className="flow-count" dx="9">
                        {count}
                      </tspan>
                    </text>
                  </>
                )}
              </g>
            );
          })}
        </svg>
      </div>
      <div className="radar-status">
        <span aria-live="polite">
          {selected ? (
            <>
              {label(selected)} · {selected.ids.length} 个岗位 ·{" "}
              {"from" in selected
                ? "占本轮 " +
                  percent(selected.ids.length, selected.from.ids.length)
                : "占总投递 " + percent(selected.ids.length, total)}
            </>
          ) : (
            "悬停查看流向和占比，点击查看岗位"
          )}
        </span>
        <span>已投递包含全部岗位，轮次和结果按勾选统计</span>
      </div>
    </>
  );
}

export function Board() {
  const { data, error } = useData(),
    rows = data?.rows ?? [];
  const [details, setDetails] = useState(false);
  const chart = useMemo(() => flow(rows), [rows]);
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
          <h1>
            Offer 看板<i className="module-title-en">Dashboard</i>
          </h1>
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
            <div className="flow-heading">
              <h2>投递流向</h2>
              <div className="flow-modes" role="group" aria-label="展示方式">
                <button
                  aria-pressed={!details}
                  onClick={() => setDetails(false)}
                >
                  流向图
                </button>
                <button aria-pressed={details} onClick={() => setDetails(true)}>
                  明细表
                </button>
              </div>
            </div>
            {!rows.length ? (
              <div className="radar-empty">
                <h2>暂无投递</h2>
                <p>在进度雷达记录第一份投递后，这里会按勾选的结果绘制流向。</p>
              </div>
            ) : details ? (
              <Details {...chart} />
            ) : !chart.edges.length ? (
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
