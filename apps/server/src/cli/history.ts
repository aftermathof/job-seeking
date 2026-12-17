import { Router } from "express";
import { db } from "../tracker/store.ts";

export const historyRouter = Router();
db.exec(`CREATE TABLE IF NOT EXISTS copilot_messages (
  seq INTEGER PRIMARY KEY, id TEXT UNIQUE NOT NULL, role TEXT NOT NULL,
  text TEXT NOT NULL, status TEXT, interrupted INTEGER NOT NULL
)`);

// Preserve the original continuous conversation under one legacy ID.
if (
  !db
    .prepare("PRAGMA table_info(copilot_messages)")
    .all()
    .some((c) => c.name === "thread")
) {
  db.exec(
    "ALTER TABLE copilot_messages ADD COLUMN thread TEXT NOT NULL DEFAULT 'legacy'",
  );
}
const validThread = (id: unknown) =>
  typeof id === "string" && (id === "legacy" || /^[a-f0-9-]{36}$/.test(id));

// Persist display text only. Model actions must never become executable after a restart.
historyRouter.get("/", (_, res) => {
  res.json(
    db
      .prepare(
        "SELECT thread,id,role,text,status,interrupted FROM copilot_messages ORDER BY seq",
      )
      .all(),
  );
});
historyRouter.post("/", (req, res) => {
  const {
    thread = "legacy",
    id,
    role,
    text,
    status,
    interrupted,
  } = req.body ?? {};
  if (
    !validThread(thread) ||
    typeof id !== "string" ||
    !/^[a-f0-9-]{36}$/.test(id) ||
    !["user", "assistant"].includes(role) ||
    typeof text !== "string" ||
    text.length > 1000000 ||
    (status != null && (typeof status !== "string" || status.length > 2000))
  )
    return res.sendStatus(400);
  db.prepare(
    `INSERT INTO copilot_messages (thread,id,role,text,status,interrupted)
      VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET status=excluded.status WHERE thread=excluded.thread`,
  ).run(thread, id, role, text, status ?? null, interrupted ? 1 : 0);
  res.sendStatus(204);
});
historyRouter.post("/clear", (req, res) => {
  const { thread } = req.body ?? {};
  if (thread === undefined) db.exec("DELETE FROM copilot_messages");
  else if (validThread(thread))
    db.prepare("DELETE FROM copilot_messages WHERE thread=?").run(thread);
  else return res.sendStatus(400);
  res.sendStatus(204);
});
