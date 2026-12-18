import { configureNotifications, notificationSettings, sendQueued } from "./notify.ts";
import { Router } from "express";
import { list, save, db, clean, readState, writeState, setDeadline, setOutcome } from "./store.ts";
import { platforms, dimensions, type Ratings } from "../../../tracking.ts";
const router = Router();
export { router as trackerRouter };
router.get("/notifications", (_, res) => {
  try {
    res.json(notificationSettings());
  } catch {
    res.status(500).json({ error: "无法读取本机飞书配置" });
  }
});
router.post("/notifications", (req, res) => {
  try {
    const error = configureNotifications(req.body ?? {});
    if (error) return res.status(400).json({ error });
    res.json(notificationSettings());
  } catch {
    res.status(500).json({ error: "保存失败，请检查 .env.local 文件和写入权限" });
  }
});
router.get("/", (_, res) =>
  res.json({
    rows: list().rows.map((row) => ({
      ...row,
      platform: platforms.includes(row.platform) ? row.platform : "官网",
      evidence: "",
      history: row.history.map((h) => ({ ...h, evidence: "" })),
    })),
    comparison: comparison(),
  }),
);
router.post("/outcome", (req, res) => {
  const { id, previous, outcome } = req.body;
  if (!setOutcome(id, previous, outcome))
    return res.status(409).json({ error: "结果已变更，请刷新后重试。" });
  res.sendStatus(204);
});
router.post("/deadline", (req, res) => {
  const { id, previous, deadline } = req.body;
  if (!setDeadline(id, previous, deadline))
    return res.status(409).json({ error: "截止时间已变更，请刷新后重试。" });
  res.sendStatus(204);
});
router.post("/position", (req, res) => {
  const { id, previous, position } = req.body;
  const name = clean(position, 180);
  if (
    !Number.isSafeInteger(id) ||
    typeof previous !== "string" ||
    !name ||
    ["待确认", "岗位待补充"].includes(name)
  )
    return res.status(400).json({ error: "请输入有效的岗位名称。" });
  const result = db
    .prepare(
      "UPDATE applications SET position=? WHERE id=? AND position=? AND archived=0",
    )
    .run(name, id, previous);
  if (!result.changes)
    return res.status(409).json({ error: "记录已变更，请刷新后重试。" });
  res.sendStatus(204);
});
router.post("/", async (req, res) => {
  if (req.body.platform !== undefined && !platforms.includes(req.body.platform))
    return res.status(400).json({ error: "请选择官网、实习僧或 Boss 直聘" });
  const { notificationId, ...row } = save(req.body);
  if (!notificationId) return res.json(row);
  const sent = await sendQueued(notificationId).catch(() => false);
  res.json({ ...row, notificationFailed: !sent, message: sent ? "进度已保存，已推送至飞书" : "进度已保存，飞书推送未确认，请核对机器人消息" });
});
function comparison(): Ratings {
  const saved = readState("comparison");
  return saved
    ? JSON.parse(saved)
    : { weights: dimensions.map(() => 1), ratings: {} };
}
router.post("/ratings", (req, res) => {
  const { weights, ratings } = req.body;
  const valid = (arr: unknown, weight = false) =>
    Array.isArray(arr) &&
    arr.length === dimensions.length &&
    arr.every(
      (n) =>
        (!weight && n === null) ||
        (Number.isInteger(n) &&
          n >= (weight ? 0 : 1) &&
          n <= (weight ? 100 : 10)),
    );
  if (
    !valid(weights, true) ||
    !weights.some(Boolean) ||
    !ratings ||
    typeof ratings !== "object" ||
    Array.isArray(ratings) ||
    Object.entries(ratings).some(
      ([id, values]) =>
        !/^\d+$/.test(id) ||
        !valid(values) ||
        !db.prepare("SELECT id FROM applications WHERE id=?").get(Number(id)),
    )
  )
    throw Error("请核对权重与评分范围");
  writeState("comparison", JSON.stringify({ weights, ratings }));
  res.sendStatus(204);
});
router.post("/archive", (req, res) => {
  const id = Number(req.body.id);
  db.prepare("UPDATE applications SET archived=? WHERE id=?").run(
    req.body.restore ? 0 : 1,
    id,
  );
  db.prepare(
    "UPDATE notify_logs SET status='cancelled' WHERE application_id=? AND status IN ('queued','uncertain','failed')",
  ).run(id);
  res.sendStatus(204);
});
router.use(
  (
    err: Error,
    _req: import("express").Request,
    res: import("express").Response,
    _next: import("express").NextFunction,
  ) => {
    res.status(400).json({
      error: /^[\u4e00-\u9fff]/.test(err.message)
        ? err.message
        : "无法保存，请检查输入和本地配置",
    });
  },
);
