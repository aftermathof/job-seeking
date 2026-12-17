import { useEffect, useRef, useState } from "react";
import type { Suggestion } from "./Advice";
import { request, type Data } from "./radar/api";
import { today } from "../../tracking";
import { api, type Portal } from "./apply/common";

export type Message = {
  id: string;
  role: "user" | "assistant";
  text: string;
  suggestion?: Suggestion;
  status?: string;
  interrupted?: boolean;
};
const url = "/api/copilot";
const empty: Message[] = [];
export function archive(m: Message): Message {
  if (m.role === "user") return m;
  const { suggestion, ...rest } = m;
  return {
    ...rest,
    text: [m.text.split("<action>")[0].trim(), suggestion?.summary]
      .filter(Boolean)
      .join("\n"),
    status:
      m.status === "处理中…"
        ? "请核对操作结果"
        : (m.status ?? (suggestion ? "未执行，需重新发起" : undefined)),
  };
}
export function useHistory() {
  const [threads, setThreads] = useState<Record<string, Message[]>>({});
  const [thread, select] = useState<string>(() => crypto.randomUUID());
  const log = threads[thread] ?? empty;
  function update(next: Message[] | ((previous: Message[]) => Message[])) {
    setThreads((all) => ({
      ...all,
      [thread]: typeof next === "function" ? next(all[thread] ?? empty) : next,
    }));
  }
  function switchTo(id: string = crypto.randomUUID()) {
    select(id);
    // Keep old suggestions as text, never restore an executable action.
    if (log.length) update((messages) => messages.map(archive));
  }
  const history = Object.entries(threads)
    .filter(([, items]) => items.length)
    .reverse();

  const [ready, mark] = useState(false);
  const [problem, report] = useState("");
  const queue = useRef(Promise.resolve());
  useEffect(() => {
    fetch(url)
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((data) => {
        const groups: Record<string, Message[]> = {};
        for (const { thread = "legacy", ...message } of data)
          (groups[thread] ??= []).push(message);
        setThreads(groups);
        mark(true);
      })
      .catch(() => report("历史加载失败，请刷新重试。"));
  }, []);
  function store(message?: Message, remove?: string) {
    const body = JSON.stringify(
      message ? { thread, ...archive(message) } : { thread: remove },
    );
    queue.current = queue.current
      .then(async () => {
        const r = await fetch(url + (message ? "" : "/clear"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
          keepalive: new Blob([body]).size < 60000,
        });
        if (!r.ok) throw Error();
        if (!message) {
          setThreads((all) => {
            if (!remove) return {};
            const next = { ...all };
            delete next[remove];
            return next;
          });
          report("");
        }
      })
      .catch(() => report("聊天记录未能保存，请检查本地服务。"));
    return queue.current;
  }
  function setStatus(index: number, status: string) {
    const next = { ...log[index], status };
    update((prev) => prev.map((m) => (m.id === next.id ? next : m)));
    void store(next);
  }
  return {
    thread,
    history,
    switchTo,
    log,
    update,
    store,
    setStatus,
    ready,
    problem,
  };
}

// Only pass materials relevant to the requested operation to the model.
export async function materials(prompt: string, scene: string, current: any) {
  const data: Record<string, unknown> = { currentModule: scene, date: today() };
  if (
    /^(?:请|帮我|请帮我)?(?:打开|进入|切换到|前往|回到|返回)\s*(?:Offer\s*(?:海|看板)|简历工坊|投递发射台|进度雷达|模拟面试|主页|首页)[。！! ]*$/i.test(
      prompt.trim(),
    )
  )
    return data;
  if (
    /投递|进度|面试|看板|录用|岗位|截止|测评|offer|ddl|记录|统计|一面|二面|三面|简历已发/i.test(
      prompt,
    )
  ) {
    const { rows } = await request<Data>();
    const matched = rows.filter(
      (r) => prompt.includes(r.company) || prompt.includes(r.position),
    );
    data.total = rows.length;
    data.offers = rows.filter((r) => r.outcome.endsWith("O")).length;
    data.jobs = (matched.length ? matched : rows)
      .slice(0, 150)
      .map(
        ({
          id,
          company,
          position,
          platform,
          stage,
          deadline,
          outcome,
          date,
        }) => ({
          id,
          company,
          position,
          platform,
          stage,
          deadline,
          outcome,
          date,
        }),
      );
    data.selected = current?.selected?.id;
    data.matchedCount = matched.length || rows.length;
    data.counts = current?.counts;
    data.mock = current?.mock;
  }
  if (/官网|企业|公司列表|公司目录/.test(prompt)) {
    data.portals = (await api<Portal[]>("companies")).map((p) => p.name);
  }
  if (/简历|排版|latex|选区|选中.*段|定稿|resume/i.test(prompt)) {
    if (current?.source) data.resume = current;
    else {
      const r = await fetch("/api/resume");
      if (!r.ok) throw Error("读取简历失败");
      const { source, latest_confirmed_version_id } = await r.json();
      data.resume = {
        source: source.slice(0, 14000),
        resume_version: latest_confirmed_version_id,
      };
    }
  }
  return data;
}
