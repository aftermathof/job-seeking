import { Router, type Request, type Response } from "express";
import { writeFileSync, existsSync, rmSync } from "node:fs";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { readResume, resumeImage } from "../resume/index.ts";
import * as store from "./data.ts";
import * as queue from "./queue.ts";


import { ensure, str, settings, parsePlatform, InputError } from "./data.ts";
export const applyRouter = Router();
applyRouter.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
function post(
  route: string,
  fn: (body: any, req: Request, res: Response) => unknown,
) {
  applyRouter.post(route, async (req, res) => {
    try {
      const value = await fn(req.body ?? {}, req, res);
      if (!res.destroyed) res.json(value ?? {});
    } catch (e) {
      if (!res.destroyed)
        res.status(e instanceof InputError ? 400 : 500).json({
          error:
            e instanceof InputError
              ? e.message
              : "操作未完成，请检查输入、本地工具或磁盘。",
        });
    }
  });
}
applyRouter.get("/companies", (_req, res) => {
  res.json(store.portals());
});
applyRouter.get("/config", (_req, res) => {
  res.json(settings());
});
applyRouter.get("/status", (_req, res) => {
  res.json(queue.status());
});
applyRouter.get("/image", (req, res) => {
  const { image } = settings();
  if (!image || image !== req.query.id || !existsSync(queue.picture(image))) {
    res.sendStatus(404);
    return;
  }
  res.sendFile(queue.picture(image));
});
post("/companies", (body) => store.savePortal(body));
post("/companies/delete", (body) => store.removePortal(body.id));
post("/resume", () => {
  const resume = readResume();
  ensure(resume?.text, "请先在简历工坊确认含可读取文字的定稿。");
  return { text: resume.text.slice(0, 12000), id: resume.id };
});
post("/config", (body) => {
  queue.cancelPreview();
  return store.saveConfig(body);
});
post("/image", async (body) => {
  const old = settings().image;
  let image = "";
  if (!body.remove) {
    const data = body.latest
      ? resumeImage()
      : Buffer.from(str(body.data, 12000000, true), "base64");
    ensure(data, "未找到定稿截图，请先生成定稿或直接上传图片。");
    ensure(data.length <= 8 * 1024 * 1024, "图片不能超过 8 MB。");
    let png: Buffer;
    try {
      const source = sharp(data, { limitInputPixels: 25000000 });
      const { format } = await source.metadata();
      ensure(
        ["png", "jpeg", "webp"].includes(format),
        "请选择 PNG、JPEG 或 WebP。",
      );
      png = await source.rotate().png().toBuffer();
    } catch {
      throw new InputError("请使用 2500 万像素以内的 PNG、JPEG 或 WebP 图片。");
    }
    image = createHash("sha256").update(png).digest("hex");
    ensure(
      !queue.status().busy && settings().image === old,
      "任务进行中或截图已更新。",
    );
    writeFileSync(queue.picture(image), png);
  }
  ensure(!queue.status().busy, "队列进行中，无法更换截图。");
  queue.cancelPreview();
  store.setImage(image);
  if (old && old !== image) rmSync(queue.picture(old), { force: true });
  return { image };
});
post("/prepare", async (body) => {
  await queue.prepare(parsePlatform(body.platform));
  return queue.status();
});
post("/close", () => {
  queue.close();
  return queue.status();
});
post("/preview", (body) => queue.preview(body.indices, body.attach === true));
post("/send", (body) => {
  queue.send(body.token, body.confirm);
  return queue.status();
});
post("/stop", () => {
  queue.stop();
  return queue.status();
});
