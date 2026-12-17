import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
} from "node:fs";
import { once } from "node:events";
import path from "node:path";
import express from "express";
import { createMockRouter } from "./router.ts";
import { defaults } from "../../../models.ts";

test("开面冻结简历、校验逐轮状态、保存历史并安全写入 Obsidian", async (t) => {
  const parent = path.resolve(import.meta.dirname, "../../../../workspace");
  mkdirSync(parent, { recursive: true });
  const root = mkdtempSync(path.join(parent, "mock-qa-"));
  const db = new DatabaseSync(":memory:");
  let latest = "v2";
  const app = express()
    .use(express.json())
    .use(
      "/api/mock",
      createMockRouter(
        root,
        (id) => ({
          id: id === "latest" ? latest : id,
          createdAt: new Date().toISOString(),
          text: "测试版简历",
          source: "测试版源码",
          ledger: "测试版证据",
        }),
        db,
      ),
    );
  const server = app.listen(0, "127.0.0.1");
  t.after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
    assert.equal(path.dirname(root), parent);
    assert.match(path.basename(root), /^mock-qa-[a-zA-Z0-9]+$/);
    rmSync(root, { recursive: true, force: true });
  });
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = "http://127.0.0.1:" + address.port + "/api/mock";
  async function call(uri: string, body?: object, expected = 200) {
    const res = await fetch(
      base + uri,
      body
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }
        : {},
    );
    const data = await res.json();
    assert.equal(res.status, expected, JSON.stringify(data));
    return data;
  }
  const setup = {
    company: "甲/乙",
    position: "产品:实习",
    round: "业务面",
    limit: 2,
  };
  for (const round of ["AI 面", "HR 面", "业务面", "压力面"]) {
    assert.equal(
      (await call("/sessions", { ...setup, round }, 201)).round,
      round,
    );
  }
  await call("/sessions", { ...setup, round: "技术面" }, 400);
  const session = await call("/sessions", setup, 201);
  assert.equal(session.resume.id, "v2");
  latest = "v3";
  await call("/sessions", { ...setup, resumeVersion: "draft" }, 400);
  assert.equal(
    (
      await call(
        "/sessions",
        { ...setup, resumeVersion: "draft", allowDraft: true },
        201,
      )
    ).resume.id,
    "draft",
  );
  assert.equal(
    (await call("/sessions", { ...setup, resumeVersion: "v1" }, 201)).resume.id,
    "v1",
  );
  const uri = "/sessions/" + session.id;
  const choice = defaults("agy");
  const q = {
    action: "question",
    intent: "项目职责",
    question: "你负责什么？",
    required: "个人贡献",
    choice,
  };
  await call(uri, { action: "answer", answer: "提前回答", version: 1 }, 400);
  await call(uri, { ...q, version: 1 });
  await call(uri, { ...q, version: 2 }, 400);
  await call(uri, { ...q, version: 1 }, 409);
  await call(uri, { action: "hint", hint: "说清职责", version: 2 });
  await call(uri, {
    action: "answer",
    answer: "我整理了需求表 | 测试",
    version: 3,
  });
  await call(uri, { ...q, question: "怎样验收？", version: 4 });
  const item = {
    status: "部分验证",
    evidence: "已回答 | 缺范围",
    next: "补充范围",
  };
  const grade = {
    action: "assess",
    version: 5,
    index: 0,
    item: {
      ...item,
      criteria: [20, 18, 14, 21],
      reference: "我先整理需求，再按优先级逐条核对。",
    },
    choice,
  };
  await call(
    uri,
    { ...grade, item: { ...grade.item, criteria: [26, 22, 22, 22] } },
    400,
  );
  const graded = await call(uri, grade);
  assert.equal(graded.turns[0].assessment.score, 73);
  assert.ok((await call(uri)).note.includes("参考答案"));
  const review = {
    action: "review",
    unansweredReference: "我会先明确验收标准。",
    choice,
    summary: "职责明确",
    warning: "待补充",
    actions: "核对范围",
    version: 6,
  };
  await call(uri, { ...review, unansweredReference: "" }, 400);
  await call(uri, review);
  const saved = await call(uri);
  assert.equal(saved.resume.id, "v2");
  assert.equal(saved.review.items[1].status, "未作答");
  assert.equal(saved.review.score, 73);
  assert.equal(path.dirname(saved.file), path.join(root, "History"));
  assert.equal(readFileSync(saved.file, "utf8"), saved.note);
  for (const text of [
    "我先整理需求",
    "明确验收标准",
    "综合评价 · 73",
    "AI 评价 · 73",
    "改进建议",
  ])
    assert.ok(saved.note.includes(text));
  const history = (await call("")).rows.find(
    (r: { id: string }) => r.id === session.id,
  );
  assert.equal(history.count, 1);
  assert.equal(history.reviewed, 1);
  await call("/folders", { directory: "../" }, 400);
  await call("/folders", { directory: process.env.SystemRoot || "/etc" }, 400);
  const directory = realpathSync.native(root);
  assert.equal(
    (await call("/folders?dir=" + encodeURIComponent(directory))).directory,
    directory,
  );
  await call("/folders", { directory });
  assert.equal((await call("")).folder, directory);
  const first = await call(uri, { action: "export", version: 7 });
  const second = await call(uri, { action: "export", version: 8 });
  assert.notEqual(first.file, second.file);
  assert.equal(path.dirname(first.file), directory);
  assert.ok(first.file.endsWith("甲_乙-产品_实习-业务面模拟面试复盘.md"));
  const note = readFileSync(first.file, "utf8");
  assert.equal(note, readFileSync(second.file, "utf8"));
  assert.equal(note, saved.note);
  for (const part of [
    'resume_version: "v2"',
    "> [!summary]",
    "> [!warning]",
    "[[简历-v2",
    "## 逐题评估",
    "我整理了需求表 | 测试",
    "说清职责",
    "未作答",
  ])
    assert.ok(note.includes(part));
  const retry = await call("/sessions", { retryId: session.id }, 201);
  assert.equal(retry.resume.id, "v2");
  assert.ok(retry.prior.includes("补充范围"));
  const retryUri = "/sessions/" + retry.id;
  let state = retry;
  for (const [index, criteria] of [
    [0, [20, 18, 14, 21]],
    [1, [25, 23, 22, 24]],
  ] as const) {
    state = await call(retryUri, { ...q, version: state.version });
    state = await call(retryUri, {
      action: "answer",
      answer: "回答 " + (index + 1),
      version: state.version,
    });
    state = await call(retryUri, {
      ...grade,
      index,
      item: { ...grade.item, criteria },
      version: state.version,
    });
  }
  const completed = await call(retryUri, { ...review, version: state.version });
  assert.equal(completed.review.score, 84);
  assert.notEqual(completed.file, saved.file);
  assert.equal(readFileSync(saved.file, "utf8"), saved.note);
  for (const part of [
    "第 1 题",
    "第 2 题",
    "回答 1",
    "回答 2",
    "94 / 100",
    "综合评价 · 84",
  ])
    assert.ok(readFileSync(completed.file, "utf8").includes(part));
});
