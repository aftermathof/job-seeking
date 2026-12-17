import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import sharp from "sharp";
import { companies } from "../apps/web/src/companies.ts";

test("企业图标可解码、无冗余，来源表与预设入口一致", async () => {
  const web = new URL("../apps/web/", import.meta.url);
  const dir = new URL("public/brands/", web);
  const sources = readFileSync(new URL("BRANDS.md", web), "utf8")
    .split(/\r?\n/)
    .filter((line) => /^- \d+ /.test(line));
  assert.equal(sources.length, companies.length);
  assert.deepEqual(readdirSync(dir).sort(), companies.map(c => c.icon + ".png").sort());
  for (const { icon, name, site } of companies) {
    const prefix = `- ${icon} ${name} / https://${site} / `;
    assert.ok(sources.some(line => line.startsWith(prefix)), name);
    const image = sharp(fileURLToPath(new URL(icon + ".png", dir)));
    assert.equal((await image.metadata()).format, "png", name);
    await image.raw().toBuffer();
  }
});
