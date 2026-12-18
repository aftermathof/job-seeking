export const stages = {
  applied: "已投递",
  no_reply: "暂无回复",
  replied: "已回复",
  oa_hr: "待测评",
  assessed: "已测评",
  interview: "面试",
  offer: "已 Offer",
  rejected: "已挂",
  withdrawn: "已拒绝",
  pending_confirm: "待确认",
} as const;
export type Stage = keyof typeof stages;
export const stageIds = Object.keys(stages) as Stage[];
export const progressStages = [
  "applied", "oa_hr", "assessed", "interview", "rejected", "offer", "withdrawn",
] as const satisfies readonly Stage[];
export function progressStage(stage: Stage) {
  return stage === "no_reply" || stage === "replied" ? "applied" : stage;
}
export const platforms = ["官网", "实习僧", "Boss直聘"];
export type History = {
  id: number;
  application_id: number;
  stage: Stage;
  date: string;
  evidence: string;
  source: string;
};
export type Application = {
  outcome: string;
  id: number;
  deadline: string;
  company: string;
  position: string;
  platform: string;
  stage: Stage;
  date: string;
  evidence: string;
  next: string;
  jd: string;
  url: string;
  details: string;
  city: string;
  history: History[];
};
// Wall-clock minutes, independent of the date a stage was recorded.
export function validDeadline(value: unknown): value is string {
  if (value === "") return true;
  if (typeof value !== "string" || !/^[1-9]\d{3}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/.test(value)) return false;
  const time = Date.parse(value + ":00Z");
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 16) === value;
}
export function deadlineLabel(value: string) {
  return value ? Number(value.slice(5, 7)) + "." + Number(value.slice(8, 10)) + " - " + value.slice(11) : "设置 DDL";
}
// R/X record screening alone. Existing P/F sequences already imply screening passed.
export const resultRounds = ["简历", "一面", "二面", "三面"] as const;
export function validOutcome(value: unknown): value is string {
  return typeof value === "string" && /^(?:X|RO?|P{0,3}O?|P{0,2}F)$/.test(value);
}
// Expand to one character per checkbox row, keeping direct offers independent.
export function resultSequence(value: string) {
  if (value === "X") return "F";
  if (value.startsWith("R")) return "P" + value.slice(1);
  return value === "" || value === "O" ? value : "P" + value;
}
function encodeSequence(sequence: string) {
  if (sequence === "F") return "X";
  if (sequence === "P" || sequence === "PO") return "R" + sequence.slice(1);
  return sequence.replace(/^P/, "");
}
export function toggleRound(value: string, round: number, result: "P" | "F") {
  const prefix = "P".repeat(round);
  return encodeSequence(resultSequence(value)[round] === result ? prefix : prefix + result);
}
export function toggleOffer(value: string) {
  const sequence = resultSequence(value);
  return encodeSequence(sequence.endsWith("O") ? sequence.slice(0, -1) : sequence.replace(/F$/, "") + "O");
}
export function today(date = new Date()) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}
export const funnel = [
  "applied",
  "replied",
  "oa_hr",
  "assessed",
  "interview",
  "offer",
] as const;
export type TrackerData = {
  rows: Application[];
  notified: number;
  failed: number;
  unread: number;
};
export function notification(
  row: Pick<
    Application,
    "platform" | "company" | "position" | "stage" | "date"
  >,
) {
  const compact = (s: string) => s.replace(/\s+/g, "");
  return [
    compact(row.platform),
    compact(row.company + "-" + row.position),
    compact(stages[row.stage]),
    row.date,
  ].join(" ");
}

export const dimensions = ["薪酬福利", "成长空间", "团队氛围", "生活成本"];
export type Ratings = {
  weights: number[];
  ratings: Record<number, (number | null)[]>;
};
export function weighted({ weights, ratings }: Ratings, id: number) {
  const sum = weights.reduce((a, b) => a + b, 0);
  const values = ratings[id];
  if (!sum || !values || weights.some((w, i) => w && values[i] == null))
    return null;
  return values.reduce<number>((n, v, i) => n + (v ?? 0) * weights[i], 0) / sum;
}
