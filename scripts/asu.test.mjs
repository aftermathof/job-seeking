import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { skills } from "../apps/asu.ts";
import { promptFor } from "../apps/server/src/cli/tasks.ts";

function isolatedHome(t) {
  const home = mkdtempSync(path.join(tmpdir(), "offerlai asu-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  for (const key of ["HOME", "USERPROFILE"]) {
    const original = process.env[key];
    t.after(() => {
      if (original === undefined) delete process.env[key];
      else process.env[key] = original;
    });
    process.env[key] = home;
  }
  return home;
}

test("面试复盘同时加载 Markdown 和面试指令，本机插件仅覆盖对应技能", (t) => {
  const home = isolatedHome(t);
  const review = () => promptFor("obsidian-markdown", "模拟面试", [], {});
  const bundled = review();
  assert.match(bundled, /name: obsidian-markdown/);
  assert.match(bundled, /name: interview/);
  assert.doesNotMatch(promptFor("interview", "模拟面试", [], {}), /name: obsidian-markdown/);

  const dir = path.join(home, ".gemini/config/plugins/obsidian/skills/obsidian-markdown");
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "SKILL.md"), "本机 Markdown 规则");
  const local = review();
  assert.match(local, /本机 Markdown 规则/);
  assert.doesNotMatch(local, /name: obsidian-markdown/);
  assert.match(local, /name: interview/);
});

test("未安装 ASu 时每个菜单项都加载内置指令，本机同名指令优先", (t) => {
  const home = isolatedHome(t);
  for (const { name } of skills) {
    const file = new URL(`../apps/server/vendor/asu-skills/skills/${name}/SKILL.md`, import.meta.url);
    const rules = readFileSync(file, "utf8");
    assert.ok(rules.includes("name: " + name));
    assert.ok(promptFor(name, "简历工坊", [], {}).includes(rules), name);
  }
  const dir = path.join(home, ".agents", "skills", "great-resume");
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "SKILL.md"), "本机自定义规则");
  const prompt = promptFor("", "Copilot", [{ role: "user", text: "/great-resume" }], {});
  assert.match(prompt, /本机自定义规则/);
  assert.doesNotMatch(prompt, /name: great-resume/);
});
