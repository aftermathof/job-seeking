import type { Application } from "./tracking.ts";

export const boardLabels = {
  applied: "已投递",
  first: "一面",
  second: "二面",
  third: "三面",
  rejected: "已挂",
  offer: "Offer",
} as const;
export type BoardStage = keyof typeof boardLabels;
const rounds = ["first", "second", "third"] as const;
export const boardStages = Object.keys(boardLabels) as BoardStage[];
type Group = { key: string; ids: number[] };
export type Vertex = Group & { depth: number; stage: BoardStage };
export type Edge = Group & { from: Vertex; to: Vertex };

export function journey(outcome = ""): BoardStage[] {
  const steps: BoardStage[] = ["applied"];
  if (outcome === "X") return ["applied", "rejected"];
  if (outcome === "R") return ["applied", "first"];
  if (outcome === "RO") return ["applied", "first", "offer"];
  const offer = outcome.endsWith("O");
  const failed = outcome.endsWith("F");
  // A pass advances to the next round unless the company already made an offer.
  const count = offer
    ? outcome.length - 1
    : failed || !outcome
      ? outcome.length
      : outcome.length + 1;
  steps.push(...rounds.slice(0, count));
  if (failed) steps.push("rejected");
  if (offer) steps.push("offer");
  return steps;
}

export function flow(rows: Pick<Application, "id" | "outcome">[]) {
  const routes = rows.map((row) => ({
    id: row.id,
    steps: journey(row.outcome),
  }));
  const present = new Set(routes.flatMap((r) => r.steps));
  const order: BoardStage[] = [
    "applied",
    ...rounds.filter((s) => present.has(s)),
  ];
  const columns: Vertex[][] = [];
  const links = new Map<string, Edge>();
  const ids = new Map(boardStages.map((stage) => [stage, [] as number[]]));
  for (const { id, steps } of routes) {
    let prior: Vertex | undefined;
    for (const stage of steps) {
      const depth =
        stage === "rejected" || stage === "offer"
          ? order.length
          : order.indexOf(stage);
      const col = (columns[depth] ??= []);
      let node = col.find((v) => v.stage === stage);
      if (!node) {
        node = { depth, key: stage, stage, ids: ids.get(stage)! };
        col.push(node);
      }
      node.ids.push(id);
      if (prior) {
        const key = prior.key + "/" + node.key;
        let edge = links.get(key);
        if (!edge) {
          edge = { from: prior, to: node, ids: [], key };
          links.set(key, edge);
        }
        edge.ids.push(id);
      }
      prior = node;
    }
  }
  for (const col of columns)
    col.sort(
      (a, b) => boardStages.indexOf(a.stage) - boardStages.indexOf(b.stage),
    );
  const edges = [...links.values()].sort(
    (a, b) =>
      b.to.depth - b.from.depth - (a.to.depth - a.from.depth) ||
      boardStages.indexOf(a.to.stage) - boardStages.indexOf(b.to.stage),
  );
  return { columns, edges, ids };
}
