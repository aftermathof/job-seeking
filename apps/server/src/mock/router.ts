import { rounds, normalizeRound } from "../../../rounds.ts";
import { Router } from "express";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { spawn } from "node:child_process";
import path from "node:path";
import { browse, destination, exportNote, markdown } from "./notes.ts";
import type { ResumeSnapshot, Session, Assessment } from "./types.ts";
import type { Choice } from "../../../models.ts";

const now = () => new Date().toISOString();
function requireThat(test: unknown, message: string): asserts test {
  if (!test) throw new Error(message);
}
function field(s: unknown, limit: number, optional = false) {
  requireThat(
    typeof s === "string" && s.length <= limit && (optional || s.trim()),
    "请检查输入内容，填写必要字段并确认长度。",
  );
  return s.trim();
}
function model(c: Choice): Choice {
  requireThat(c && ["agy", "codex"].includes(c.engine), "请选择本机模型。");
  return {
    engine: c.engine,
    model: field(c.model, 100),
    effort: field(c.effort, 20, true),
  };
}
function assessment(a: Assessment, choice: Choice) {
  requireThat(
    a && ["已验证", "部分验证", "未验证", "存在矛盾"].includes(a.status),
    "逐题评估状态不完整，请重新评分。",
  );
  const criteria = a.criteria;
  requireThat(
    Array.isArray(criteria) &&
      criteria.length === 4 &&
      criteria.every((n) => Number.isInteger(n) && n >= 0 && n <= 25),
    "评分格式不正确，回答已保存，请重试。",
  );
  return {
    status: a.status,
    evidence: field(a.evidence, 3000),
    next: field(a.next, 3000),
    reference: field(a.reference, 6000),
    criteria,
    score: criteria.reduce((a, b) => a + b, 0),
    choice: model(choice),
  };
}
export function createMockRouter(
  root: string,
  readResume: (id: string) => ResumeSnapshot | null,
  database?: DatabaseSync,
  history = path.join(root, "History"),
) {
  const router = Router();
  const base = history;
  const folder = path.join(root, "mock");
  mkdirSync(folder, { recursive: true });
  try {
    mkdirSync(base, { recursive: true });
  } catch {
    /* Retry on export without blocking local sessions. */
  }

  const db = database ?? new DatabaseSync(path.join(folder, "sessions.sqlite"));
  db.exec(`PRAGMA busy_timeout=2500;
 CREATE TABLE IF NOT EXISTS mock_sessions(id TEXT PRIMARY KEY, updated TEXT NOT NULL, data TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS folders(path TEXT PRIMARY KEY, pinned TEXT NOT NULL);`);
  function find(id: string): Session {
    const row = db.prepare("SELECT data FROM mock_sessions WHERE id=?").get(id);
    requireThat(row, "未找到会话，请刷新历史记录。");
    return JSON.parse(String(row.data));
  }
  function save(s: Session) {
    s.version += 1;
    s.updated = now();
    db.prepare(
      "INSERT INTO mock_sessions VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET updated=excluded.updated,data=excluded.data",
    ).run(s.id, s.updated, JSON.stringify(s));
    return s;
  }
  function archive(s: Session) {
    try {
      mkdirSync(base, { recursive: true });
      s.file = exportNote(s, destination(base, true));
      delete s.archiveError;
    } catch {
      s.archiveError =
        "复盘已保存，未能写入 History。请检查目录权限后重试归档。";
    }
  }
  function preferences() {
    const folders = db
      .prepare("SELECT path FROM folders ORDER BY pinned DESC LIMIT 8")
      .all()
      .map((r) => String(r.path));
    return { folders, folder: folders[0] ?? base, base, home: homedir() };
  }
  router.use((_, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  router.get("/", (_, res) => {
    const rows = db
      .prepare(
        `SELECT id,updated,json_extract(data,'$.company') AS company,json_extract(data,'$.position') AS position,json_extract(data,'$.round') AS round,json_extract(data,'$.limit') AS "limit",json_extract(data,'$.resume.id') AS resumeVersion,json_extract(data,'$.review') IS NOT NULL AS reviewed,
 json_array_length(data,'$.turns') - CASE WHEN json_array_length(data,'$.turns')>0 AND json_extract(data,'$.turns[#-1].answer') IS NULL THEN 1 ELSE 0 END AS count
 FROM mock_sessions ORDER BY updated DESC`,
      )
      .all();
    res.json({ ...preferences(), rows });
  });
  router.get("/folders", (req, res) => res.json(browse(req.query.dir)));
  router.post("/folders", (req, res) => {
    const dir = destination(req.body?.directory, true);
    db.prepare("INSERT OR REPLACE INTO folders VALUES(?,?)").run(dir, now());
    res.json(preferences());
  });
  router.get("/sessions/:id", (req, res) => {
    const session = find(req.params.id);
    res.json({ ...session, note: session.note ?? markdown(session) });
  });
  router.post("/sessions", (req, res) => {
    const input = req.body ?? {};
    const previous = input.retryId ? find(field(input.retryId, 60)) : null;
    if (previous) requireThat(previous.review, "请从已有复盘的会话开始复练。");
    const version =
      previous?.resume.id ?? field(input.resumeVersion ?? "latest", 128);
    requireThat(
      version !== "draft" || input.allowDraft === true || !!previous,
      "请先明确允许使用草稿。",
    );
    const resume = previous?.resume ?? readResume(version);
    requireThat(
      resume && (resume.text.trim() || resume.source.trim()),
      "没有可用的简历，请到简历工坊导入或确认定稿。",
    );
    const source = previous ?? input;
    const round = field(source.round, 80);
    requireThat(
      previous || rounds.some((r) => r === round),
      "请选择 AI 面、HR 面、业务面或压力面。",
    );
    requireThat(
      Number.isInteger(source.limit) && source.limit >= 1 && source.limit <= 12,
      "问题数量应为 1 至 12。",
    );
    const prior = previous?.review?.items.flatMap((a, i) =>
      a.status === "已验证"
        ? []
        : [{ question: previous.turns[i].question, ...a }],
    );
    const session: Session = {
      id: randomUUID(),
      created: now(),
      updated: now(),
      version: 0,
      company: field(source.company, 100),
      position: field(source.position, 120),
      jd: field(source.jd ?? "", 18000, true),
      round: normalizeRound(round),
      limit: source.limit,
      resume: {
        id: resume.id,
        createdAt: resume.createdAt,
        source: resume.source,
        text: resume.text,
        ledger: resume.ledger,
      },
      ...(prior?.length ? { prior: JSON.stringify(prior) } : {}),
      turns: [],
    };
    res.status(201).json(save(session));
  });
  router.post("/sessions/:id", (req, res) => {
    const s = find(req.params.id);
    const body = req.body ?? {};
    if (body.version !== s.version) {
      res
        .status(409)
        .json({ error: "另一页面已更新这场面试，请从历史记录重新打开。" });
      return;
    }
    const last = s.turns.at(-1);
    if (body.action === "archive") {
      requireThat(s.review && s.note && !s.file, "仅可重试未归档的复盘。");
      archive(s);
    } else if (body.action === "export") {
      requireThat(s.review && s.note, "请先生成复盘。");
      const dir = destination(body.directory ?? preferences().folder, true);
      s.file = exportNote(s, dir);
    } else if (body.action === "open") {
      requireThat(s.file, "尚未写入复盘。");
      const dir = destination(path.dirname(s.file), true);
      const cmd =
        process.platform === "win32"
          ? "explorer.exe"
          : process.platform === "darwin"
            ? "open"
            : "xdg-open";
      const child = spawn(cmd, [dir], { windowsHide: true, stdio: "ignore" });
      child.once("error", () =>
        res
          .status(500)
          .json({ error: "无法打开文件夹，请复制路径后手动打开。" }),
      );
      child.once("spawn", () => res.json(s));
      child.unref();
      return;
    } else {
      requireThat(!s.review, "已完成的面试可在历史中复练。");
      switch (body.action) {
        case "question":
          requireThat(
            (!last || last.answer) && s.turns.length < s.limit,
            "请先回答当前问题，或结束本轮。",
          );
          s.turns.push({
            question: field(body.question, 4000),
            intent: field(body.intent, 300),
            required: field(body.required, 1400),
            choice: model(body.choice),
          });
          break;
        case "answer":
          requireThat(last && !last.answer, "本题已回答，请继续下一题。");
          last.answer = field(body.answer, 6000);
          break;
        case "hint":
          requireThat(last && !last.answer, "请先开始提问。");
          last.hint = field(body.hint, 2400);
          break;
        case "assess": {
          const turn = s.turns[body.index];
          requireThat(
            Number.isInteger(body.index) && turn?.answer && !turn.assessment,
            "请选择已作答且未评分的题目。",
          );
          turn.assessment = assessment(body.item, body.choice);
          break;
        }
        case "review": {
          const answered = s.turns.filter((q) => q.answer);
          requireThat(
            answered.length && answered.every((q) => q.assessment),
            "请完成已提交回答的逐题评分后再复盘。",
          );
          s.review = {
            choice: model(body.choice),
            summary: field(body.summary, 6000),
            warning: field(body.warning, 6000),
            actions: field(body.actions, 6000),
            score: Math.round(
              answered.reduce((sum, q) => sum + q.assessment!.score!, 0) /
                answered.length,
            ),
            items: s.turns.map(
              (q) =>
                q.assessment ?? {
                  status: "未作答",
                  evidence: "本题未提交回答",
                  next: q.required,
                  reference: field(body.unansweredReference, 6000),
                },
            ),
          };
          s.note = markdown(s);
          archive(s);
          break;
        }
        default:
          throw new Error("未知面试操作。");
      }
    }
    res.json(save(s));
  });
  router.use(((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const system = "code" in error;
    res.status(system ? 500 : 400).json({
      error: system
        ? "本机文件操作失败，请检查路径与写入权限。"
        : error.message,
    });
  }) as import("express").ErrorRequestHandler);
  return router;
}
