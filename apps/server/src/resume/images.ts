import { Router } from "express";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { dir } from "./compiler.ts";
const storage = path.join(dir, "images");
export type ProjectImage = { name: string; id: string };
const filename = (s: unknown): s is string =>
  typeof s === "string" &&
  /^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,84}\.(?:jpg|jpeg|png)$/iu.test(s) &&
  !/^(con|prn|aux|nul|com\d|lpt\d)[. ]/i.test(s);
function file(id: unknown) {
  if (typeof id !== "string" || !/^[0-9a-f]{64}\.(jpg|png)$/.test(id))
    throw Error();
  return path.join(storage, id);
}
export function loadImages(images: ProjectImage[]) {
  if (!Array.isArray(images) || images.length > 16) throw Error();
  const map = new Map<string, Buffer>(),
    keys = new Set<string>();
  for (const { name, id } of images) {
    if (
      !filename(name) ||
      keys.has(name.toLowerCase()) ||
      /\.png$/i.test(name) !== id.endsWith(".png")
    )
      throw Error();
    keys.add(name.toLowerCase());
    map.set(name, readFileSync(file(id)));
  }
  return map;
}
export const imageRouter = Router();
imageRouter.post("/images", async (req, res) => {
  try {
    const { name, data } = req.body;
    if (!filename(name))
      throw Error(
        "文件名仅支持中英文、数字、空格、点、短横线与下划线，格式为 JPG 或 PNG。",
      );
    if (typeof data !== "string" || data.length > 11200000)
      throw Error("图片不能超过 8 MB。");
    const image = sharp(Buffer.from(data, "base64"), {
      limitInputPixels: 25000000,
    });
    const info = await image.metadata();
    if (!["jpeg", "png"].includes(info.format)) throw Error();
    const png = /\.png$/i.test(name);
    const bytes = await (
      png ? image.rotate().png() : image.rotate().jpeg({ quality: 96 })
    ).toBuffer();
    if (bytes.length > 8388608) throw Error("请压缩图片后重试。");
    const id =
      createHash("sha256").update(bytes).digest("hex") +
      (png ? ".png" : ".jpg");
    mkdirSync(storage, { recursive: true });
    if (!existsSync(file(id))) writeFileSync(file(id), bytes, { flag: "wx" });
    res.json({ name, id });
  } catch (e) {
    const reason = (e as Error).message;
    res
      .status(400)
      .json({
        error: /^(文件名|图片不能|请压缩)/.test(reason)
          ? reason
          : "请使用有效的 JPG 或 PNG 图片，最大 2500 万像素。",
      });
  }
});
imageRouter.get("/images/:id", (req, res) => {
  try {
    const f = file(req.params.id);
    if (existsSync(f)) return res.sendFile(f);
  } catch {}
  res.sendStatus(404);
});
