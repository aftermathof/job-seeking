import { imageRouter, loadImages, type ProjectImage } from "./images.ts";
import { template } from "../../../resume-template.ts";
import { Router } from "express";
import { randomUUID } from "node:crypto";
import {
  mkdirSync,
  readFileSync,
  existsSync,
  writeFileSync,
  renameSync,
  copyFileSync,
  readdirSync,
  statSync,
  rmSync,
} from "node:fs";
import path from "node:path";
import {
  build,
  cachedBuild,
  buildId as compilationId,
  buildFile,
  sourceLine,
  hash,
  dir,
} from "./compiler.ts";

type Snapshot = {
  id: string;
  createdAt: string;
  source: string;
  text: string;
  ledger: string;
  files?: ProjectImage[];
};
const archive = path.join(dir, "versions");
const tex = path.join(dir, "main.tex");
const meta = path.join(dir, "draft.json");
const latest = path.join(dir, "latest_confirmed_version_id");
mkdirSync(archive, { recursive: true });
function atomic(file: string, data: string) {
  const tmp = file + "." + randomUUID();
  writeFileSync(tmp, data);
  renameSync(tmp, file);
}
function read(file: string) {
  return readFileSync(file, "utf8");
}
function version(id: string) {
  if (id === "latest" && existsSync(latest)) id = read(latest).trim();
  if (!/^v[1-9]\d*$/.test(id)) return null;
  const folder = path.join(archive, id);
  return existsSync(path.join(folder, "resume.json")) ? folder : null;
}
export function listVersions() {
  return readdirSync(archive)
    .filter((id) => version(id) && id !== "latest")
    .sort((a, b) => Number(b.slice(1)) - Number(a.slice(1)))
    .map((id) => {
      const { createdAt } = JSON.parse(
        read(path.join(archive, id, "resume.json")),
      );
      return { id, createdAt: createdAt as string };
    });
}
function draft() {
  const source = existsSync(tex) ? read(tex) : "";
  const saved = existsSync(meta)
    ? JSON.parse(read(meta))
    : { ledger: "", jd: "" };
  const ledger = String(saved.ledger ?? ""),
    jd = String(saved.jd ?? "");
  const createdAt = existsSync(tex) ? statSync(tex).mtime.toISOString() : "";
  const files: ProjectImage[] = saved.files ?? [];
  const revision = hash(JSON.stringify([source, ledger, jd, files]));
  return { source, ledger, jd, files, createdAt, revision };
}
export function readResume(id = "latest"): Snapshot | null {
  if (id === "draft") {
    const { source, ledger, createdAt } = draft();
    if (!source.trim()) return null;
    const text = source
      .split("\\begin{document}")
      .pop()!
      .replace(/%.*$/gm, "")
      .replace(/\\[a-zA-Z]+\*?(?:\[[^\]]*\])?|[{}]/g, " ")
      .trim();
    return { id, source, text, ledger, createdAt };
  }
  const folder = version(id);
  return folder ? JSON.parse(read(path.join(folder, "resume.json"))) : null;
}
export function resumeImage(id = "latest"): Buffer | null {
  const folder = version(id);
  if (!folder) return null;
  return readFileSync(path.join(folder, "first.png"));
}
function versions() {
  return {
    versions: listVersions(),
    latest_confirmed_version_id: existsSync(latest)
      ? read(latest).trim()
      : null,
    hasDraft: !!readResume("draft"),
  };
}
const valid = (value: unknown, limit = 200000): value is string =>
  typeof value === "string" && value.length <= limit && !value.includes("\0");
const router = Router();
router.use((_, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
router.use(imageRouter);
router.get("/", (_, res) => {
  const current = draft();
  let preview = null;
  try {
    preview = cachedBuild(compilationId(current.source || template, loadImages(current.files)));
  } catch {
    // Keep the editor accessible when an attachment is missing.
  }
  res.json({ ...current, ...versions(), preview });
});
router.get("/versions", (_, res) => res.json(versions()));
router.get("/versions/:id", (req, res) => {
  const entry = readResume(req.params.id);
  return entry ? res.json(entry) : res.sendStatus(404);
});
router.put("/draft", (req, res) => {
  const { source, ledger, jd, revision } = req.body;
  if (!valid(source) || !valid(ledger, 50000) || !valid(jd, 50000))
    return res.status(400).json({
      error: "请检查源码与附件长度。源码最多 20 万字，账本和 JD 各 5 万字。",
    });
  if (draft().revision !== revision)
    return res
      .status(409)
      .json({ error: "草稿已在另一处修改，请先下载当前源码再刷新。" });
  const files = req.body.files ?? draft().files;
  try {
    loadImages(files);
  } catch {
    return res.status(400).json({ error: "请检查图片名称、数量和内容。" });
  }
  atomic(tex, source);
  atomic(meta, JSON.stringify({ ledger, jd, files }));
  res.json({ revision: draft().revision });
});
router.post("/compile", async (req, res) => {
  const { source } = req.body;
  if (!valid(source) || !source.trim())
    return res.status(400).json({ error: "请输入有效的 LaTeX 源码。" });
  let images;
  try {
    images = loadImages(req.body.files ?? draft().files);
  } catch {
    return res.status(400).json({ error: "简历图片不可用，请重新上传。" });
  }
  const job = build(source, images, req.body.force === true);
  if (!job) return res.status(429).json({ error: "编译器忙，请稍后重试。" });
  return res.json(await job);
});
router.post("/locate", async (req, res) => {
  const { id, page, x, y } = req.body;
  if (
    typeof id !== "string" ||
    !/^[a-f0-9]{64}$/.test(id) ||
    !Number.isInteger(page) ||
    page < 1 ||
    page > 10000 ||
    ![x, y].every((v) => Number.isFinite(v) && v >= 0 && v <= 100000)
  )
    return res.sendStatus(400);
  res.json({ line: await sourceLine(id, page, x, y) });
});
router.get("/pdf/:id", (req, res) => {
  const { id } = req.params;
  const folder = version(id);
  const file = folder
    ? path.join(folder, "main.pdf")
    : /^[a-f0-9]{64}$/.test(id)
      ? buildFile(id)
      : null;
  if (!file || !existsSync(file)) return res.sendStatus(404);
  res.type("pdf").sendFile(file);
});
router.get("/image/:id", (req, res) => {
  const png = resumeImage(req.params.id);
  return png ? res.type("png").send(png) : res.sendStatus(404);
});
router.post("/confirm", (req, res) => {
  const { revision, buildId, text, png } = req.body;
  const current = draft();
  if (
    revision !== current.revision ||
    buildId !== compilationId(current.source, loadImages(current.files)) ||
    !existsSync(buildFile(buildId))
  )
    return res.status(409).json({ error: "请等待最新草稿完成保存和编译。" });
  if (
    !valid(text, 400000) ||
    !valid(png, 20000000) ||
    !png.startsWith("data:image/png;base64,")
  )
    return res.status(400).json({ error: "请重新生成首图。" });
  const image = Buffer.from(png.split(",")[1], "base64");
  if (!image.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")))
    return res.sendStatus(400);
  const last = listVersions()[0];
  const id = "v" + (last ? Number(last.id.slice(1)) + 1 : 1);
  const entry: Snapshot = {
    id,
    createdAt: new Date().toISOString(),
    source: current.source,
    ledger: current.ledger,
    files: current.files,
    text,
  };
  const temp = path.join(archive, randomUUID());
  mkdirSync(temp);
  try {
    copyFileSync(buildFile(buildId), path.join(temp, "main.pdf"));
    writeFileSync(path.join(temp, "first.png"), image);
    writeFileSync(path.join(temp, "main.tex"), entry.source);
    writeFileSync(path.join(temp, "resume.json"), JSON.stringify(entry));
    renameSync(temp, path.join(archive, id));
    atomic(latest, id);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
  res.json(versions());
});
export const resumeRouter = router;
