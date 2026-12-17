import assert from "node:assert/strict";
import { test } from "node:test";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import express from "express";
import { promptFor } from "../apps/server/src/cli/tasks.ts";

test("全局操作协议跨模块一致，简历内的任务使用独立指令", () => {
  const messages = [{ role: "user", text: "打开 Offer 看板" }];
  const data = { currentModule: "简历工坊" };
  const prompt = promptFor("", "全局工作台", messages, data);
  assert.match(prompt, /tracker.deadline/);
  assert.match(prompt, /navigate/);
  assert.doesNotMatch(
    promptFor("make-resume", "make-resume", messages, data),
    /tracker.deadline/,
  );
});

test("Copilot 历史按发送顺序恢复，更新状态不重复写入，清空不影响投递", async (t) => {
  process.env.NODE_ENV = "test";
  const { historyRouter } = await import("../apps/server/src/cli/history.ts");
  const { save, list } = await import("../apps/server/src/tracker/store.ts");
  save({ company: "示例企业", position: "运营" });
  const server = express()
    .use(express.json())
    .use(historyRouter)
    .listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const url = "http://127.0.0.1:" + server.address().port;
  const post = (body, path = "") =>
    fetch(url + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  const get = async () => (await fetch(url)).json();
  assert.equal((await post({ role: "system" })).status, 400);
  await post({ id: randomUUID(), role: "user", text: "记录投递" });
  const reply = {
    id: randomUUID(),
    role: "assistant",
    text: "确认投递",
    suggestion: { action: "tracker.upsert" },
  };
  await post(reply);
  await post({ ...reply, status: "进度已保存" });
  const rows = await get();
  assert.deepEqual(
    rows.map((r) => r.text),
    ["记录投递", "确认投递"],
  );
  assert.equal(rows[1].status, "进度已保存");
  assert.equal(rows[1].suggestion, undefined);
  const thread = randomUUID();
  await post({ thread, id: randomUUID(), role: "user", text: "另一段对话" });
  assert.deepEqual(
    (await get()).map((r) => r.thread),
    ["legacy", "legacy", thread],
  );
  assert.equal((await post({ thread: "bad" }, "/clear")).status, 400);
  await post({ thread }, "/clear");
  assert.deepEqual(await get(), rows);
  await post({}, "/clear");
  assert.deepEqual(await get(), []);
  assert.equal(list().rows.length, 1);
});
