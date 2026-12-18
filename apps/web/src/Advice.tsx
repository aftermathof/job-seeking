import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { request } from "./radar/api";
import { navigate } from "./workbench";
import {
  notification,
  resultRounds,
  resultSequence,
  stages,
  validOutcome,
  validDeadline,
  type TrackerData,
} from "../../tracking";

const targets: Record<string, number> = {
  "resume.patch": 0,
  "resume.confirm_latest": 0,
  "mock.export_obsidian": 1,
  "apply.prepare_greeting": 2,
  "apply.cua_send": 2,
};
const actions: Record<string, string> = {
  "tracker.deadline": "保存截止时间",
  "tracker.outcome": "保存结果",
  "tracker.upsert": "保存进度",
  "mock.start": "打开面试配置",
  "mock.export_obsidian": "归档复盘",
  "resume.patch": "查看简历修改",
  "resume.confirm_latest": "确认定稿",
  "apply.prepare_greeting": "准备招呼语",
  "apply.cua_send": "查看发送队列",
  navigate: "打开模块",
};
type Fields = Record<string, unknown>;
type Action = { action: string; summary: string; payload: Fields };
export type Suggestion = Action & {
  preview?: string;
  revision: number;
  record?: string;
  source?: string;
};
function object(v: unknown): v is Fields {
  return !!v && typeof v === "object" && !Array.isArray(v);
}
function string(v: unknown, max: number) {
  return typeof v === "string" && !!v.trim() && v.length <= max;
}
function id(v: unknown) {
  return typeof v === "number" && Number.isSafeInteger(v) && v > 0;
}
function valid({ action, payload: p }: Action) {
  const allowed = (...fields: string[]) =>
    Object.keys(p).every((key) => fields.includes(key));
  const strings = (caps: Record<string, number>) =>
    Object.keys(p).every(
      (k) => typeof p[k] === "string" && p[k].length <= caps[k],
    );
  switch (action) {
    case "navigate":
      return (
        allowed("page") &&
        typeof p.page === "number" &&
        Number.isInteger(p.page) &&
        p.page >= -1 &&
        p.page < 5
      );
    case "mock.start":
      return (
        allowed("company", "position", "jd") &&
        strings({ company: 100, position: 120, jd: 18000 })
      );
    case "apply.prepare_greeting":
      return allowed("text") && string(p.text, 1500);
    case "resume.patch":
      return (
        allowed("before", "after") &&
        string(p.before, 200000) &&
        typeof p.after === "string" &&
        p.after.length <= 200000
      );
    case "tracker.deadline":
      return allowed("id", "deadline") && id(p.id) && validDeadline(p.deadline);
    case "tracker.outcome":
      return allowed("id", "outcome") && id(p.id) && validOutcome(p.outcome);
    case "tracker.upsert": {
      const caps: Record<string, number> = {
        company: 120,
        position: 180,
        stage: 32,
        platform: 40,
        jd: 40000,
        date: 10,
        details: 6000,
        url: 2048,
        city: 100,
      };
      if (
        !allowed("id", ...Object.keys(caps)) ||
        !Object.keys(p).some((k) => k !== "id")
      )
        return false;
      if (
        p.id !== undefined
          ? !id(p.id)
          : !string(p.company, 120) || !string(p.position, 180)
      )
        return false;
      if (
        p.stage !== undefined &&
        (typeof p.stage !== "string" || !Object.hasOwn(stages, p.stage))
      )
        return false;
      return Object.keys(p).every(
        (k) =>
          k === "id" || (typeof p[k] === "string" && p[k].length <= caps[k]),
      );
    }
    case "apply.cua_send":
    case "resume.confirm_latest":
    case "mock.export_obsidian":
      return allowed();
    default:
      return false;
  }
}
function parse(text: string): Action | undefined {
  if (
    text.split("<action>").length !== 2 ||
    text.split("</action>").length !== 2
  )
    return;
  const json = text.match(
    /(?:^|\n)[ \t]*<action>([\s\S]*?)<\/action>\s*$/,
  )?.[1];
  if (!json) return;
  try {
    const value = JSON.parse(json);
    if (
      object(value) &&
      typeof value.action === "string" &&
      Object.hasOwn(actions, value.action) &&
      string(value.summary, 500) &&
      object(value.payload) &&
      valid(value as Action)
    )
      return value as Action;
  } catch {
    /* Invalid or partial model output stays inert. */
  }
}
async function rowFor(id: unknown) {
  const data = await request<Pick<TrackerData, "rows">>();
  const row = data.rows.find((r) => r.id === id);
  if (!row) throw Error("记录不存在，请重新选择。");
  return row;
}
export async function prepareSuggestion(
  text: string,
  page: number,
  revision: number,
  context: unknown,
): Promise<Suggestion | undefined> {
  const data = parse(text);
  if (!data) return;
  const { action, payload } = data;
  if (
    ["mock.export_obsidian", "apply.cua_send"].includes(action) &&
    targets[action] !== page
  )
    throw Error("请先打开对应模块，再发起此操作。");
  const suggestion: Suggestion = {
    action,
    payload,
    summary: data.summary,
    revision,
  };
  if (action === "mock.export_obsidian") {
    const m = object(context) ? context.mock : null;
    if (!object(m) || !m.reviewed || !string(m.id, 80))
      throw Error("请先打开已复盘的面试记录。");
    suggestion.payload = { id: m.id };
    suggestion.preview = [m.company, m.position, m.round, m.folder].join(" · ");
  } else if (action === "resume.confirm_latest" || action === "resume.patch") {
    if (!object(context) || !context.source) throw Error("请先打开简历草稿。");
    suggestion.source = String(context.source);
    suggestion.preview =
      "当前草稿 · 上次定稿 " + (context.resume_version || "暂无");
  } else if (action.startsWith("tracker.") && payload.id !== undefined) {
    const row = await rowFor(payload.id);
    suggestion.record = JSON.stringify(row);
    suggestion.preview = "原进度　" + notification(row);
    if (action === "tracker.outcome") {
      const describe = (v: string) =>
        [...resultSequence(v)]
          .map((c, i) =>
            c === "O"
              ? "已拿到 Offer"
              : resultRounds[i] + (c === "P" ? "通过" : "未通过"),
          )
          .join("，") || "未勾选";
      suggestion.preview +=
        "\n" +
        describe(row.outcome) +
        " → " +
        describe(String(payload.outcome));
    }
    if (action === "tracker.deadline")
      suggestion.preview +=
        "\n" +
        (row.deadline || "未设置") +
        " → " +
        (payload.deadline || "清除截止时间");
  }
  return suggestion;
}
export function Advice({
  text,
  suggestion: data,
  status,
  enabled,
  onStatus,
  onClose,
  revision,
  page,
  current,
  go,
}: {
  page: number;
  current: () => any;
  go: (page: number) => void;
  text: string;
  suggestion?: Suggestion;
  status?: string;
  enabled: boolean;
  onStatus: (value: string) => void;
  onClose: () => void;
  revision: () => number;
}) {
  async function confirm({
    action,
    payload,
    record,
    revision: initial,
  }: Suggestion) {
    if (!enabled || status) return;
    onStatus("处理中…");
    try {
      if (record && JSON.stringify(await rowFor(payload.id)) !== record)
        throw Error("记录已变更，请重新核对。");
      if (action === "navigate" || action === "mock.start") {
        navigate(
          action === "mock.start" ? 1 : Number(payload.page),
          action === "mock.start" ? payload : undefined,
        );
      } else if (Object.hasOwn(targets, action)) {
        if (
          action.startsWith("resume.")
            ? current()?.source !== data?.source ||
              (action === "resume.confirm_latest" && !current()?.ready)
            : initial !== revision() && action !== "apply.prepare_greeting"
        )
          throw Error("页面或材料已变更，请重新发起。");
        window.dispatchEvent(
          new CustomEvent("seek:action", { detail: { action, payload } }),
        );
      } else if (
        action === "tracker.deadline" ||
        action === "tracker.outcome"
      ) {
        const key = action === "tracker.deadline" ? "deadline" : "outcome";
        await request("/" + key, {
          ...payload,
          previous: JSON.parse(record!)[key],
        });
        window.dispatchEvent(new Event("seek:refresh"));
        onStatus("已保存");
        return;
      } else {
        const result = await request<{ message?: string }>("", payload);
        window.dispatchEvent(new Event("seek:refresh"));
        onStatus(result.message ?? "进度已保存");
        return;
      }
      onStatus("已交给当前模块处理");
      onClose();
    } catch (e) {
      onStatus((e as Error).message);
    }
  }
  const content = text.split("<action>")[0];
  return (
    <div className="copilot-reply">
      <div className="pilot-md">
        <Markdown
          remarkPlugins={[remarkGfm]}
          skipHtml
          components={{
            img: ({ alt }) => <span>{alt}</span>,
            a: ({ href, children }) =>
              href && /^https?:\/\//i.test(href) ? (
                <a href={href} target="_blank" rel="noopener noreferrer">
                  {children}
                </a>
              ) : (
                <span>{children}</span>
              ),
          }}
        >
          {content}
        </Markdown>
      </div>
      {data && (
        <div className="action-block">
          <b>{data.summary}</b>
          {data.preview && <p>{data.preview}</p>}
          {Object.keys(data.payload).length > 0 && (
            <pre>{JSON.stringify(data.payload, null, 2)}</pre>
          )}
          {status ? (
            <small role="status">{status}</small>
          ) : !enabled ? (
            <small>建议已失效</small>
          ) : (
            <div>
              <button onClick={() => onStatus("已取消")}>取消</button>
              {Object.hasOwn(targets, data.action) &&
              targets[data.action] !== page ? (
                <button onClick={() => go(targets[data.action])}>
                  前往目标模块核对
                </button>
              ) : (
                <button onClick={() => confirm(data)}>
                  {actions[data.action]}
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {!data && status && <small role="status">{status}</small>}
    </div>
  );
}
