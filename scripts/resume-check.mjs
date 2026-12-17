import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { once } from "node:events";
import path from "node:path";
import express from "express";
import sharp from "sharp";
const workspace = path.resolve(import.meta.dirname, "../workspace");
mkdirSync(workspace, { recursive: true });
const root = mkdtempSync(path.join(workspace, "resume-check-"));
process.env.NODE_ENV = "test";
process.env.SEEK_RESUME_TEST_DIR = root;
const { dir } = await import("../apps/server/src/resume/compiler.ts");
assert.equal(realpathSync(dir), realpathSync(root));
const { resumeRouter } = await import("../apps/server/src/resume/index.ts");
const app = express();
app.use(express.json({ limit: "24mb" }), resumeRouter);
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
async function send(route, body, status = 200) {
  const res = await fetch(
    "http://127.0.0.1:" + server.address().port + route,
    body
      ? {
          method: route === "/draft" ? "PUT" : "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );
  const data = await res.json();
  assert.equal(res.status, status, JSON.stringify(data).slice(0, 200));
  return data;
}
try {
  const raw = await sharp({
    create: { width: 100, height: 80, channels: 3, background: "#2563eb" },
  })
    .png()
    .toBuffer();
  const data = raw.toString("base64");
  await send("/images", { name: "../photo.jpg", data }, 400);
  const image = await send("/images", { name: "photo.jpg", data });
  const files = [image];
  const source = [
    "\\documentclass{article}",
    "\\usepackage{graphicx,fontawesome5,xeCJK}",
    "\\setCJKmainfont{Microsoft YaHei}",
    "\\begin{document}",
    "中文简历 \\faPhone\\IfFileExists{photo.jpg}{\\includegraphics[width=2cm]{photo.jpg}}{NONE}",
    "\\end{document}",
  ].join("\n");
  const start = await send("/");
  const { revision } = await send("/draft", { ...start, source, files });
  const without = await send("/compile", { source, files: [] });
  assert.equal((await send("/")).preview, null);
  const result = await send("/compile", { source, files });
  assert.ok(!without.error && !result.error, result.error || without.error);
  assert.notEqual(result.id, without.id);
  const pdf = path.join(root, "builds", result.id + ".pdf");
  const timestamp = statSync(pdf).mtimeMs;
  assert.deepEqual((await send("/")).preview, result);
  assert.deepEqual(await send("/compile", { source, files }), result);
  assert.equal(statSync(pdf).mtimeMs, timestamp);
  await send("/compile", { source, files, force: true });
  assert.ok(statSync(pdf).mtimeMs > timestamp);
  writeFileSync(pdf + ".json", "{");
  assert.equal((await send("/")).preview, null);
  assert.deepEqual(await send("/compile", { source, files }), result);
  assert.deepEqual((await send("/")).preview, result);
  const confirm = {
    revision,
    text: "测试",
    png: "data:image/png;base64," + data,
  };
  await send("/confirm", { ...confirm, buildId: without.id }, 409);
  await send("/confirm", { ...confirm, buildId: result.id });
  await send("/draft", { ...start, source, files: [], revision });
  assert.deepEqual((await send("/versions/v1")).files, files);
  assert.deepEqual((await send("/")).files, []);
  assert.equal((await send("/")).preview.id, without.id);
  const error = await send("/compile", {
    source: source.replace("graphicx", "offerlaimissingpackage"),
    files,
  });
  assert.match(error.error, /offerlaimissingpackage/i);
  const repeated = await send("/compile", {
    source: [
      "\\documentclass{article}",
      "\\begin{document}",
      "Sample duplicate\\par",
      "\\vspace{5cm}",
      "Sample duplicate\\par",
      "\\end{document}",
    ].join("\n"),
    files: [],
  });
  const point = { id: repeated.id, page: 1, x: 173 };
  for (const [y, line] of [[131, 3], [284, 5]]) {
    assert.equal((await send("/locate", { ...point, y })).line, line);
  }
  console.log("SyncTeX resolves repeated text to distinct source lines");
  console.log(
    "XeLaTeX + fontawesome5 + photo, cache, snapshots and error diagnostics OK",
  );
} finally {
  server.close();
  if (
    path.dirname(root) === workspace &&
    path.basename(root).startsWith("resume-check-")
  )
    rmSync(root, { recursive: true, force: true });
}
