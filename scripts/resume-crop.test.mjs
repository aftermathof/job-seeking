import test from "node:test";
import assert from "node:assert/strict";
import { verticalCrop } from "../apps/web/src/resume/crop.ts";

test("PNG balances margins and preserves pale lines, blank pages and edge content", () => {
  const page = new Uint8ClampedArray(160 * 100 * 4).fill(255);
  const crop = () => verticalCrop(page, 160, 100);
  assert.deepEqual(crop(), { y: 0, height: 100 });
  page[160 * 4 * 8] = 249;
  page[160 * 4 * 77 - 2] = 0;
  assert.deepEqual(crop(), { y: 6, height: 73 });
  page[0] = 0;
  assert.deepEqual(crop(), { y: 0, height: 77 });
});
