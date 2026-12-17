import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import {
  today,
  platforms,
  validDeadline,
  validOutcome,
  stages,
  notification,
  type Stage,
  type Application,
  type History,
  type TrackerData,
} from "../../../tracking.ts";

export const root = path.resolve(import.meta.dirname, "../../../..");
export const dir = path.join(root, "workspace");
mkdirSync(dir, { recursive: true });
export const db = new DatabaseSync(
  process.env.NODE_ENV === "test" ? ":memory:" : path.join(dir, "seek.sqlite"),
);
db.exec(`
PRAGMA journal_mode=WAL;
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS applications(
 id INTEGER PRIMARY KEY,company TEXT NOT NULL,position TEXT NOT NULL,platform TEXT NOT NULL,stage TEXT NOT NULL,date TEXT NOT NULL,evidence TEXT,next TEXT,jd TEXT,url TEXT,details TEXT,city TEXT,archived INTEGER DEFAULT 0,unread INTEGER DEFAULT 0,updated INTEGER);
CREATE TABLE IF NOT EXISTS stage_history(id INTEGER PRIMARY KEY,application_id INTEGER NOT NULL REFERENCES applications(id),stage TEXT,date TEXT,evidence TEXT,source TEXT);
CREATE TABLE IF NOT EXISTS notify_logs(id TEXT PRIMARY KEY, application_id INTEGER,message TEXT,status TEXT,created INTEGER);
CREATE TABLE IF NOT EXISTS state(key TEXT PRIMARY KEY,value TEXT);
CREATE INDEX IF NOT EXISTS history_app ON stage_history(application_id);
UPDATE notify_logs SET status='uncertain' WHERE status='sending';
`);
if (!db.prepare("PRAGMA table_info(applications)").all().some(c => c.name === "deadline")) {
  db.exec("ALTER TABLE applications ADD COLUMN deadline TEXT NOT NULL DEFAULT ''");
}
if (!db.prepare("PRAGMA table_info(applications)").all().some(c => c.name === "outcome")) {
  db.exec("ALTER TABLE applications ADD COLUMN outcome TEXT NOT NULL DEFAULT '';");
}
export function setOutcome(id: number, previous: string, outcome: string) {
  if (!Number.isSafeInteger(id) || !validOutcome(previous) || !validOutcome(outcome))
    throw Error("面试结果无效");
  return db.prepare("UPDATE applications SET outcome=? WHERE id=? AND outcome=? AND archived=0")
    .run(outcome, id, previous).changes;
}
export function setDeadline(id: number, previous: string, deadline: string) {
  if (!Number.isSafeInteger(id) || !validDeadline(previous) || !validDeadline(deadline))
    throw Error("请填写有效的截止日期和时间");
  return db.prepare("UPDATE applications SET deadline=? WHERE id=? AND deadline=? AND archived=0")
    .run(deadline, id, previous).changes;
}
export const hash = (...args: unknown[]) =>
  createHash("sha256").update(JSON.stringify(args)).digest("hex");
export const readState = (key: string) =>
  db.prepare("SELECT value FROM state WHERE key=?").get(key)?.value as
    string | undefined;
export const writeState = (key: string, value: string) =>
  db.prepare("INSERT OR REPLACE INTO state VALUES(?,?)").run(key, value);
export function transaction<T>(job: () => T) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = job();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
export function list(): TrackerData {
  const rows = db
    .prepare(
      "SELECT * FROM applications WHERE archived=0 ORDER BY stage='pending_confirm' DESC,unread DESC,date DESC,updated DESC,id DESC",
    )
    .all() as unknown as Application[];
  const index = new Map(
    rows.map((r) => {
      r.history = [];
      return [r.id, r];
    }),
  );
  for (const event of db
    .prepare("SELECT * FROM stage_history ORDER BY id")
    .iterate() as unknown as Iterable<History>)
    index.get(event.application_id)?.history.push(event);
  const count = (where: string) =>
    Number(
      db.prepare("SELECT COUNT(*) AS n FROM notify_logs WHERE " + where).get()
        ?.n,
    );
  return {
    rows,
    unread: Number(
      db
        .prepare("SELECT sum(unread) n FROM applications WHERE archived=0")
        .get()?.n ?? 0,
    ),
    notified: count("status='sent'"),
    failed: count("status IN ('failed','uncertain','queued')"),
  };
}
export function clean(value: unknown, n = 120) {
  if (typeof value !== "string" || value.trim().length > n)
    throw Error("字段格式或长度不正确");
  return value.trim();
}
export type Entry = Partial<Omit<Application, "stage" | "history">> & {
  stage?: string;
};
function upsert(input: Entry): Application & { notificationId?: string } {
  if (!input || typeof input !== "object") throw Error("请填写岗位信息");
  const old = input.id
    ? (db
        .prepare("SELECT * FROM applications WHERE id=? AND archived=0")
        .get(Number(input.id)) as unknown as Application)
    : undefined;
  if (input.id && !old) throw Error("记录不存在");
  const merged = { ...old, ...input };
  const company = clean(merged.company),
    position = clean(merged.position, 180),
    platform = clean(merged.platform ?? "官网", 40),
    stage = clean(merged.stage ?? "applied") as Stage;
  const date = clean(input.date ?? today(), 10);
  if (
    !company ||
    !position ||
    !platform ||
    !Object.hasOwn(stages, stage) ||
    !/^\d{4}-\d\d-\d\d$/.test(date) ||
    !Number.isFinite(Date.parse(date)) ||
    new Date(date).toISOString().slice(0, 10) !== date
  )
    throw Error("请核对公司、岗位、阶段和日期");
  const deadline = merged.deadline ?? "";
  if (!validDeadline(deadline)) throw Error("请填写有效的截止日期和时间");
  const data = {
    company,
    position,
    platform,
    stage,
    date,
    evidence: clean(merged.evidence ?? "", 4000),
    next: clean(merged.next ?? "", 500),
    jd: clean(merged.jd ?? "", 40000),
    url: clean(merged.url ?? "", 2048),
    details: clean(merged.details ?? "", 6000),
    city: clean(merged.city ?? "", 100),
    deadline,
  };
  if (data.url && !/^https?:\/\/[^\s]+$/i.test(data.url))
    throw Error("岗位链接需为 http 或 https 地址");
  const values = Object.values(data),
    now = Date.now();
  const id = old
    ? old.id
    : Number(
        db
          .prepare(
            "INSERT INTO applications(company,position,platform,stage,date,evidence,next,jd,url,details,city,deadline,updated,unread) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
          )
          .run(...values, now, 0).lastInsertRowid,
      );
  if (old)
    db.prepare(
      "UPDATE applications SET company=?,position=?,platform=?,stage=?,date=?,evidence=?,next=?,jd=?,url=?,details=?,city=?,deadline=?,updated=?,unread=? WHERE id=?",
    ).run(...values, now, 0, id);
  const changed = old?.stage !== stage;
  let notificationId: string | undefined;
  if (changed || data.evidence !== old?.evidence) {
    const event = db
      .prepare(
        "INSERT INTO stage_history(application_id,stage,date,evidence,source) VALUES (?,?,?,?,?)",
      )
      .run(id, stage, date, data.evidence, platform);
    if (
      changed &&
      stage !== "pending_confirm" &&
      readState("notify") === "on"
    ) {
      const channel = platforms.includes(platform) ? platform : "官网";
      const key = hash(
        channel,
        company,
        position,
        stage,
        String(event.lastInsertRowid),
      );
      const queued = db.prepare(
        "INSERT OR IGNORE INTO notify_logs VALUES(?,?,?,'queued',?)",
      ).run(
        key,
        id,
        notification({ ...data, platform: channel }),
        now,
      );
      if (queued.changes) notificationId = key;
    }
  }
  return {
    ...data,
    id,
    notificationId,
    outcome: old?.outcome ?? "",
    history: db
      .prepare("SELECT * FROM stage_history WHERE application_id=? ORDER BY id")
      .all(id) as unknown as History[],
  };
}
export function save(input: Entry) {
  return transaction(() => upsert(input));
}
