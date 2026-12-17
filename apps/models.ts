export type Engine = "agy" | "codex";
export type Choice = { engine: Engine; model: string; effort: string };
export type Model = {
  id: string;
  name: string;
  levels: string[];
  standard: string;
};
export const providers = { codex: "Codex", agy: "Antigravity" };
export const levels: Record<string, string> = {
  none: "关闭",
  minimal: "最小",
  low: "低",
  medium: "中",
  high: "高",
  xhigh: "超高",
  max: "最大",
  ultra: "极高",
  persistent: "持续",
};
export const startingModels = {
  agy: { id: "gemini-4-hydrogen", name: "Gemini 4 Hydrogen" },
  codex: { id: "gpt-6.3-astra", name: "GPT-6.3-Astra" },
};
export const defaults = (engine: Engine): Choice => ({
  engine,
  model: startingModels[engine].id,
  effort: "medium",
});
