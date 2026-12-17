import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { companies, groups } from "../../../web/src/companies.ts";

export const dir = path.resolve(
  import.meta.dirname,
  "../../../../workspace",
  process.env.NODE_ENV === "test" ? "applyQa/data" : "apply",
);
mkdirSync(dir, { recursive: true });
const db = new DatabaseSync(
  process.env.NODE_ENV === "test"
    ? ":memory:"
    : path.join(dir, "applications.sqlite"),
);
db.exec(`CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY,value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS contact (id TEXT PRIMARY KEY,day TEXT,target TEXT,job TEXT,created INTEGER,state TEXT,detail TEXT);
CREATE INDEX IF NOT EXISTS contact_day ON contact(day,target);`);
function read<T>(key: string, initial: T): T {
  const row = db.prepare("SELECT value FROM kv WHERE key=?").get(key);
  return row ? JSON.parse(String(row.value)) : structuredClone(initial);
}
function write(key: string, value: unknown) {
  db.prepare("INSERT OR REPLACE INTO kv(key,value) VALUES (?,?)").run(
    key,
    JSON.stringify(value),
  );
}
export class InputError extends Error {}
export function ensure(ok: unknown, msg: string): asserts ok {
  if (!ok) throw new InputError(msg);
}
export function str(value: unknown, max = 120, required = false) {
  ensure(
    typeof value === "string" && value.length <= max && !value.includes("\0"),
    "请检查内容长度和格式。",
  );
  const clean = value.trim();
  ensure(!required || clean, "请补全必填项。");
  return clean;
}
export function safeUrl(value: unknown) {
  let url: URL;
  try {
    url = new URL(str(value, 1600, true));
  } catch {
    throw new InputError("请输入完整的 HTTPS 地址。");
  }
  const host = url.hostname;
  ensure(
    url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port &&
      /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host) &&
      !/(?:^|\.)(?:internal|localhost|local|lan)$/i.test(host),
    "仅支持公开招聘网站的 HTTPS 链接。",
  );
  return url;
}
export type Portal = {
  id: string;
  name: string;
  site: string;
  mark: string;
  icon: number | null;
  group: number;
  referral: string;
  deadline: string;
  city: string;
  pinned: boolean;
};
const seed = companies.map((c) => ({
  ...c,
  id: "seed-" + c.icon,
  city: "",
  referral: "",
  deadline: "",
  pinned: false,
}));
export function portals() {
  // Merge the original hard-tech category without replacing saved custom portals.
  return read<Portal[]>("portals", seed)
    .map(p => p.group === 3 ? { ...p, group: 2 } : p)
    .sort(
    (a, b) => Number(b.pinned) - Number(a.pinned),
  );
}
export function savePortal(body: Portal) {
  const list = portals();
  const old = list.find((p) => p.id === body.id);
  ensure(!body.id || old, "未找到该企业。");
  const name = str(body.name, 60, true);
  ensure(
    !list.some((p) => p.name === name && p.id !== old?.id),
    "该企业已存在。",
  );
  const raw = str(body.site, 1500, true);
  const site = safeUrl(/^https?:\/\//i.test(raw) ? raw : "https://" + raw)
    .href.slice(8)
    .replace(/\/$/, "");
  ensure(Number.isInteger(body.group) && body.group >= 0 && body.group < groups.length, "请选择赛道。");
  const deadline = str(body.deadline, 10);
  ensure(
    !deadline ||
      (/^\d{4}-\d{2}-\d{2}$/.test(deadline) &&
        Number.isFinite(Date.parse(deadline)) &&
        new Date(deadline).toISOString().slice(0, 10) === deadline),
    "请检查截止日。",
  );
  const next: Portal = {
    id: old?.id || randomUUID(),
    name,
    group: body.group,
    city: str(body.city, 100),
    icon: old?.icon ?? null,
    site,
    deadline,
    referral: str(body.referral, 80),
    mark: old?.icon != null ? old.mark : name.slice(0, 3),
    pinned: body.pinned === true,
  };
  if (old) Object.assign(old, next);
  else list.unshift(next);
  write("portals", list);
  return portals();
}
export function removePortal(id: string) {
  const list = portals();
  ensure(
    list.some((p) => p.id === id),
    "未找到该企业。",
  );
  write(
    "portals",
    list.filter((p) => p.id !== id),
  );
  return portals();
}
export const platforms = ["Boss直聘", "实习僧"] as const;
export type Platform = (typeof platforms)[number];
export type Job = {
  company: string;
  position: string;
  jd: string;
  platform: Platform;
  url: string;
  recruiter: string;
};
export function parsePlatform(v: unknown): Platform {
  ensure(v === "Boss直聘" || v === "实习僧", "请选择平台。");
  return v;
}
export function platformURL(raw: string, platform: Platform) {
  const url = safeUrl(raw);
  const base = platform === "Boss直聘" ? "zhipin.com" : "shixiseng.com";
  ensure(
    url.hostname === base || url.hostname.endsWith("." + base),
    "链接域名与所选平台不一致。",
  );
  return url;
}
export function parseJob(raw: Job): Job {
  const platform = parsePlatform(raw?.platform);
  const url = raw.url ? platformURL(raw.url, platform).href : "";
  return {
    platform,
    url,
    company: str(raw.company, 80, true),
    position: str(raw.position, 100, true),
    jd: str(raw.jd, 5000),
    recruiter: str(raw.recruiter, 50),
  };
}
export type Config = {
  keywords: { word: string; active: boolean }[];
  city: string;
  salary: string;
  duration: string;
  templates: { label: string; text: string }[];
  selected: number;
  jobs: Job[];
  image: string;
};
const initial: Config = {
  keywords: [],
  city: "",
  salary: "",
  duration: "",
  templates: [
    {
      label: "通用开场",
      text: "您好，我对贵司的「{岗位}」岗位很感兴趣，想进一步了解团队的业务方向和岗位要求。方便和您沟通一下吗？",
    },
  ],
  selected: 0,
  jobs: [],
  image: "",
};
export const settings = () => read<Config>("config", initial);
export function saveConfig(v: Config) {
  ensure(
    Array.isArray(v?.keywords) &&
      v.keywords.length <= 20 &&
      Array.isArray(v.templates) &&
      v.templates.length > 0 &&
      v.templates.length <= 30 &&
      Array.isArray(v.jobs) &&
      v.jobs.length <= 150,
    "关键词上限 20 个，话术 1–30 套，岗位上限 150 个。",
  );
  ensure(
    Number.isInteger(v.selected) && v.templates[v.selected],
    "请选择有效话术。",
  );
  const result: Config = {
    keywords: v.keywords.map((k) => ({
      word: str(k.word, 60, true),
      active: k.active === true,
    })),
    city: str(v.city, 50),
    salary: str(v.salary, 50),
    duration: str(v.duration, 50),
    templates: v.templates.map((t) => ({
      label: str(t.label, 60, true),
      text: str(t.text, 1500),
    })),
    selected: v.selected,
    jobs: v.jobs.map(parseJob),
    image: settings().image,
  };
  write("config", result);
  return result;
}
export function setImage(value: string) {
  write("config", { ...settings(), image: value });
}
const today = () => new Intl.DateTimeFormat("sv-SE").format(new Date());
export function key(j: Job) {
  return JSON.stringify(
    [j.platform, j.company, j.position].map((s) =>
      s.toLocaleLowerCase().replace(/\s/g, ""),
    ),
  );
}
export function reserve(j: Job) {
  ensure(
    !db
      .prepare("SELECT id FROM contact WHERE day=? AND target=?")
      .get(today(), key(j)),
    "今日该岗位已有发送记录，请手动核对，避免重复发送。",
  );
  const id = randomUUID();
  db.prepare("INSERT INTO contact VALUES(?,?,?,?,?,?,?)").run(
    id,
    today(),
    key(j),
    JSON.stringify({ ...j, jd: "", url: "" }),
    Date.now(),
    "待核对",
    "已启动发送，若任务中断，请到平台确认。",
  );
  return id;
}
export function log(id: string, state: string, detail: string) {
  db.prepare("UPDATE contact SET state=?,detail=? WHERE id=?").run(
    state,
    detail,
    id,
  );
}
export function history() {
  return db
    .prepare(
      "SELECT created,job,state,detail FROM contact ORDER BY created DESC LIMIT 30",
    )
    .all()
    .map((r) => ({ ...r, job: JSON.parse(String(r.job)) }));
}
