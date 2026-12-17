import path from "node:path";
import {
  existsSync,
  realpathSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import type { Folder, Session } from "./types.ts";

const windows = process.platform === "win32";
const blocked = (
  windows
    ? [
        process.env.SystemRoot || "C:\\Windows",
        process.env.ProgramFiles,
        process.env["ProgramFiles(x86)"],
        process.env.ProgramData,
        process.env.LOCALAPPDATA,
        process.env.APPDATA,
      ]
    : [
        "/etc",
        "/proc",
        "/sys",
        "/root/.ssh",
        "/usr",
        "/dev",
        "/bin",
        "/sbin",
        "/boot",
        "/run",
        "/var/lib",
      ]
).filter((s): s is string => !!s);
function safe(dir: string) {
  if (!path.isAbsolute(dir) || dir.includes("\0")) return false;
  if (windows && !/^[a-z]:[\\/]/i.test(dir)) return false;
  if (
    dir
      .split(/[\\/]/)
      .some((v) =>
        /^\.(git|ssh|aws|gnupg|codex|gemini|agents|obsidian)$/i.test(v),
      )
  )
    return false;
  return !blocked.some((b) => {
    const relative = path.relative(b, dir);
    return (
      relative === "" ||
      (!relative.startsWith(".." + path.sep) &&
        relative !== ".." &&
        !path.isAbsolute(relative))
    );
  });
}
export function destination(input: unknown, write = false) {
  if (typeof input !== "string" || !safe(input) || !existsSync(input))
    throw new Error("请选择本机已有的非系统文件夹。");
  const dir = realpathSync.native(input);
  if (
    !safe(dir) ||
    !statSync(dir).isDirectory() ||
    (write && path.parse(dir).root === dir)
  )
    throw new Error("请选择有写入权限的子文件夹。");
  return dir;
}
export function browse(input: unknown): Folder {
  const directory = destination(input ?? homedir());
  const children = readdirSync(directory, { withFileTypes: true })
    .filter(
      (d) =>
        d.isDirectory() && !d.name.startsWith(".") && !d.name.startsWith("$"),
    )
    .map((d) => path.join(directory, d.name))
    .filter(safe)
    .sort((a, b) => a.localeCompare(b, "zh-CN"));
  const drives = windows
    ? [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"]
        .map((d) => d + ":\\")
        .filter((s) => existsSync(s))
    : ["/"];
  return { directory, children, drives, parent: path.dirname(directory) };
}
function clean(value: string) {
  return (
    value
      .replace(/[\\/:*?"<>|\[\]#^\x00-\x1F]/g, "_")
      .trim()
      .slice(0, 36) || "待确认"
  );
}
function day(iso: string) {
  const d = new Date(iso);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
// Plain transcript blocks keep quoted job descriptions, URLs and embeds inert.
function raw(text: string) {
  const fence = "`".repeat(
    Math.max(3, ...Array.from(text.matchAll(/`+/g), (m) => m[0].length + 1)),
  );
  return fence + "text\n" + text + "\n" + fence;
}
function plain(s: string) {
  return s.replace(/[\r\n]+/g, " ").replace(/[\\|<>\[\]*_`]/g, "\\$&");
}
export function markdown(s: Session) {
  const r = s.review;
  const date = day(s.created);
  const title =
    s.company + " · " + s.position + (r ? " 模拟面试复盘" : " 面试记录");
  const props = {
    title,
    company: s.company,
    role: s.position,
    round: s.round,
    date,
    result: r ? "模拟复盘" : "进行中",
    tags: ["interview", "interview-gap"],
    ...(r
      ? {
          cli_engine: r.choice.engine,
          model: r.choice.model,
          effort: r.choice.effort,
          score: r.score ?? null,
        }
      : {}),
    resume_version: s.resume.id,
    resume_date: s.resume.createdAt,
    session_id: s.id,
  };
  const lines = [
    "---",
    ...Object.entries(props).map(([k, v]) => k + ": " + JSON.stringify(v)),
    "---",
    "",
    "# " + plain(title),
    "",
    date +
      " · " +
      plain(s.round) +
      " · 已作答 " +
      s.turns.filter((t) => t.answer).length +
      " / " +
      s.limit,
    "",
  ];
  if (r) {
    lines.push(
      "> [!summary] 综合评价" +
        (r.score != null ? " · " + r.score + " / 100" : ""),
      "> " + plain(r.summary),
      "",
      "> [!warning] 优先补强",
      "> " + plain(r.warning),
      "",
      "## 改进建议",
      "",
      plain(r.actions),
      "",
    );
  }
  lines.push("## 逐题评估", "");
  if (s.turns.length)
    lines.push(
      "| 题号 | 考察意图 | 评分 | 证据完备度 |",
      "| --- | --- | --- | --- |",
    );
  else lines.push("已保存面试配置，尚未出题。");
  s.turns.forEach((q, i) => {
    const a = r?.items[i] ?? q.assessment;
    lines.push(
      "| " +
        [
          String(i + 1),
          q.intent,
          String(a?.score ?? "—"),
          a?.status ?? (q.answer ? "待评价" : "待回答"),
        ]
          .map(plain)
          .join(" | ") +
        " |",
    );
  });
  lines.push(
    "",
    "每题按切题程度、个人行动、证据和表达四项评分，各 25 分。综合分为已作答题目的平均分，四舍五入取整。",
    "",
    "## 逐题记录",
    "",
  );
  s.turns.forEach((q, i) => {
    const a = r?.items[i] ?? q.assessment;
    lines.push(
      "### 第 " + (i + 1) + " 题 · " + plain(q.intent),
      "",
      raw(q.question),
      "",
      "**证据要求**　" + plain(q.required),
      "",
    );
    if (q.hint) lines.push("**提示**", "", raw(q.hint), "");
    lines.push("#### 我的回答", "", raw(q.answer || "未作答"), "");
    if (a) {
      lines.push(
        "#### AI 评价" + (a.score != null ? " · " + a.score + " / 100" : ""),
        "",
      );
      if (a.criteria)
        lines.push(
          ["切题", "行动", "证据", "表达"]
            .map((name, j) => name + " " + a.criteria![j] + "/25")
            .join("　"),
          "",
        );
      lines.push(plain(a.evidence), "", "**改进建议**　" + plain(a.next), "");
      if (a.reference) lines.push("#### 参考答案", "", raw(a.reference), "");
    } else if (q.answer) lines.push("评分待生成。", "");
    lines.push(
      "提问模型 " +
        plain(q.choice.model) +
        (a?.choice ? " · 评分模型 " + plain(a.choice.model) : ""),
      "",
    );
  });
  if (s.jd) lines.push("## 岗位描述", "", raw(s.jd), "");
  lines.push(
    "[[简历-" +
      clean(s.resume.id) +
      "|关联简历版本]] · [[" +
      clean(s.company) +
      "-公司研究|公司研究笔记]] · #interview-gap",
    "",
  );
  return lines.join("\n");
}
export function exportNote(session: Session, dir: string) {
  const base =
    [
      day(session.created),
      clean(session.company),
      clean(session.position),
      clean(session.round),
    ].join("-") + "模拟面试复盘";
  for (let n = 1; n <= 999; n++) {
    const file = path.join(dir, base + (n === 1 ? "" : "-" + n) + ".md");
    try {
      writeFileSync(file, session.note!, { encoding: "utf8", flag: "wx" });
      return file;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }
  throw new Error("同名复盘过多，请切换归档目录。");
}
