import assert from "node:assert/strict";
import { test } from "node:test";

// Node strips TS at runtime. Test contacts stay in process-local SQLite.
// No browser or external messaging tools are started by these tests.
process.env.NODE_ENV = "test";
const store = await import("./data.ts");
const queue = await import("./queue.ts");
const job = {
  company: "测试企业",
  position: "渠道实习",
  platform: "Boss直聘",
  url: "",
  jd: "",
  recruiter: "招聘专员",
};
test("custom portal edits preserve local brand ids and cannot navigate to script URLs", () => {
  const list = store.portals();
  const custom = {
    ...list[0],
    id: "",
    name: "样例企业",
    site: "example.org/jobs",
  };
  assert.throws(() =>
    store.savePortal({ ...custom, site: "javascript:alert(1)" }),
  );
  const entry = store.savePortal(custom)[0];
  assert.equal(entry.icon, null);
  assert.equal(store.savePortal({ ...entry, city: "深圳" })[0].city, "深圳");
  assert.deepEqual(store.removePortal(entry.id), list);
});
test("queue accepts a personalized preview beyond five jobs and no unconfirmed sends", () => {
  const jobs = Array.from({ length: 6 }, (_, i) => ({
    ...job,
    company: job.company + i,
  }));
  store.saveConfig({
    ...store.settings(),
    jobs,
    templates: [{ label: "样例", text: "{HR}您好，想咨询{公司}的{岗位}。" }],
  });
  assert.throws(() =>
    store.parseJob({ ...job, url: "https://zhipin.com.example.org" }),
  );
  assert.equal(queue.preview([1, 2, 0, 3, 4, 5], false).items.length, 6);
  assert.throws(() => queue.preview([], false));
  assert.throws(() => queue.preview([6], false));
  assert.throws(() => queue.preview([0, 0], false));
  const plan = queue.preview([2, 1, 0], false);
  assert.equal(plan.items[0].text, "招聘专员您好，想咨询测试企业2的渠道实习。");
  assert.throws(() => queue.send(plan.token, false));
  assert.throws(() => queue.send(plan.token + "0", true));
  assert.throws(() => queue.send(plan.token, true), /CUA/);
  queue.stop();
  assert.equal(queue.status().history.length, 0);
});
test("message controls require an exact identity and reject verification challenges", () => {
  const ref = { visibility: "in_viewport", frame: "main" };
  const state = {
    status: "ok",
    snapshot: { complete: true },
    outline: "",
    refs: [
      { ...ref, role: "button", name: "发送", actions: ["click"] },
      { ...ref, role: "textbox", name: "输入消息", actions: ["type"] },
    ],
    content_refs: [
      { ...ref, role: "heading", name: "测试企业 · 渠道实习 · 招聘专员" },
    ],
  };
  assert.equal(queue.controls(state, job).field.name, "输入消息");
  assert.throws(() => queue.controls(state, { ...job, company: "测试" }));
  assert.throws(() => queue.controls({ ...state, outline: "安全验证" }, job));
  assert.throws(() =>
    queue.controls({ ...state, refs: [...state.refs, ...state.refs] }, job),
  );
});
test("both platforms allow more than 15 distinct contacts and reject duplicate jobs", () => {
  for (const platform of ["Boss直聘", "实习僧"]) {
    const jobs = Array.from({length: 18}, (_, i) => ({ ...job, platform, position: "测试岗位" + i }));
    store.saveConfig({ ...store.settings(), jobs });
    assert.equal(queue.preview(jobs.map((_, i) => i), false).items.length, jobs.length);
    for (const item of jobs) store.reserve(item);
    assert.throws(() => store.reserve(jobs[0]), /重复发送/);
  }
});
