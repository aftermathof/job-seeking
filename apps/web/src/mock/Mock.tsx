import { rounds } from "../../../rounds";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  CircleAlert,
  Clock3,
  FileText,
  FolderOpen,
  Lightbulb,
  Mic,
  RotateCcw,
  Square,
} from "lucide-react";
import type {
  Brief,
  Home,
  Session,
  Setup,
} from "../../../server/src/mock/types";
import { defaults, type Choice } from "../../../models";
import { ModelPicker } from "../ModelPicker";
import { navigate } from "../workbench";
import { request, generate, save, type Operation } from "./interview";
import { RecordView } from "./Record";
import { Destination } from "./Destination";
import "./mock.css";

type Job = { id: number; company: string; position: string; jd?: string };
type Versions = {
  versions: { id: string; createdAt: string }[];
  latest_confirmed_version_id: string | null;
  hasDraft: boolean;
};
type JobFields = Pick<Setup, "company" | "position" | "jd">;
const date = (v: string) =>
  new Date(v).toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
function fields(input?: Partial<JobFields>): JobFields {
  return {
    company: input?.company ?? "",
    position: input?.position ?? "",
    jd: input?.jd ?? "",
  };
}
function initial(): Setup {
  const settings = { round: "业务面", limit: 5 };
  try {
    return {
      ...fields(JSON.parse(sessionStorage.getItem("seek:mock") || "{}")),
      ...settings,
    };
  } catch {
    return { ...fields(), ...settings };
  }
}
function badge(id: string, created?: string) {
  return (
    <span className={"iv-badge" + (id === "draft" ? " iv-caution" : "")}>
      {id === "draft" ? <CircleAlert size={15} /> : <Check size={15} />}
      {id === "draft" ? "未确认草稿" : "确认简历 · " + id}
      {created ? " · " + date(created) : ""}
    </span>
  );
}
function review(s: Session) {
  const r = s.review!;
  return (
    <div className="iv-review">
      <h2>
        面试复盘
        {r.score != null && (
          <span className="iv-score">综合 {r.score} / 100</span>
        )}
      </h2>
      <p>{r.summary}</p>
      <div className="iv-warning">
        <strong>优先补强</strong>
        <p>{r.warning}</p>
      </div>
      <h3>面试前行动</h3>
      <p>{r.actions}</p>
      <h3>逐题回看</h3>
      {s.turns.map((q, i) => (
        <details key={i} open={i === 0}>
          <summary>
            Q{String(i + 1).padStart(2, "0")}　{q.intent} · {r.items[i].status}
          </summary>
          <p>
            <strong>{q.question}</strong>
          </p>
          <p>{q.answer || "未作答"}</p>
          <p>证据要求　{q.required}</p>
          <p>
            AI 评价　
            {r.items[i].score != null && (
              <strong>{r.items[i].score} / 100　</strong>
            )}
            {r.items[i].evidence}
          </p>
          {r.items[i].reference && (
            <p>
              <strong>参考答案　</strong>
              {r.items[i].reference}
            </p>
          )}
          <p>补强思路　{r.items[i].next}</p>
        </details>
      ))}
      <details>
        <summary>Markdown 原文</summary>
        <pre>{s.note}</pre>
      </details>
    </div>
  );
}
const tasks: Record<Operation, string> = {
  assess: "正在逐题评分并生成参考答案",
  question: "面试官正在准备问题",
  review: "正在核对回答与简历证据",
  hint: "正在准备提示",
};
export function Mock({
  choice = defaults("agy"),
  onChoice,
}: {
  choice?: Choice;
  onChoice?: (v: Choice) => void;
}) {
  const [setup, configure] = useState(initial);
  const [versions, setVersions] = useState<Versions>();
  const [source, selectSource] = useState("");
  const [jobs, setJobs] = useState<Job[]>([]);
  const [home, setHome] = useState<Home>();
  const [session, view] = useState<Session>();
  const [reading, read] = useState<Session>();
  const [answer, write] = useState("");
  const [error, warn] = useState("");
  const [task, work] = useState("");
  const [text, stream] = useState("");
  const [busy, lock] = useState(false);
  const [filter, search] = useState("");
  const [local, override] = useState(choice);
  const anchor = useRef<HTMLDivElement>(null);
  const controller = useRef<AbortController | null>(null);
  const selected = onChoice ? choice : local;
  const current = source;
  const bound = versions?.versions.find((v) => v.id === current);
  const last = session?.turns.at(-1);
  const answered = session?.turns.filter((q) => q.answer).length ?? 0;
  const ready = !!session && !session.review && !!last && !last.answer;
  const atLimit = !!session && answered >= session.limit;
  const rows = (home?.rows ?? []).filter((r) =>
    (r.company + r.position + r.round)
      .toLowerCase()
      .includes(filter.toLowerCase().trim()),
  );
  async function refresh() {
    const data = await request<Home>("/api/mock");
    setHome(data);
  }
  async function loadVersions(preferred?: string) {
    const data = await request<Versions>("/api/resume/versions");
    setVersions(data);
    selectSource(
      data.versions.find((v) => v.id === preferred)?.id ??
        data.latest_confirmed_version_id ??
        "",
    );
  }
  function show(s?: Session) {
    view(s);
    write("");
    warn("");
    stream("");
    anchor.current?.scrollTo({ top: 0 });
  }
  useEffect(() => {
    let preferred: string | undefined;
    try {
      preferred = JSON.parse(
        sessionStorage.getItem("seek:mock") || "{}",
      )?.resumeVersion;
    } catch {
      /* Ignore invalid prefill data. */
    }
    sessionStorage.removeItem("seek:mock");
    void Promise.all([refresh(), loadVersions(preferred)]).catch((e) =>
      warn(e.message),
    );
    void request<{ rows: Job[] }>("/api/tracker")
      .then((r) => setJobs(r.rows ?? []))
      .catch(() => setJobs([]));
    return () => controller.current?.abort();
  }, []);
  useEffect(() => {
    const info = session ?? setup;
    const mock = {
      id: session?.id,
      company: info.company,
      position: info.position,
      round: info.round,
      count: answered,
      resumeVersion: session?.resume.id ?? current,
      reviewed: !!session?.review,
      folder: home?.folder,
    };
    window.dispatchEvent(new CustomEvent("seek:context", { detail: { mock } }));
  }, [session, setup, current, home?.folder, answered]);
  useEffect(() => {
    function prefill(e: Event) {
      if (
        (e as CustomEvent).detail !== 1 ||
        !sessionStorage.getItem("seek:mock")
      )
        return;
      if (controller.current || answer.trim()) {
        warn("请先完成当前回答或停止生成，再打开新的面试配置。");
        sessionStorage.removeItem("seek:mock");
        return;
      }
      configure(initial());
      sessionStorage.removeItem("seek:mock");
      newSession();
    }
    function action(e: Event) {
      const { action, payload } = (e as CustomEvent).detail ?? {};
      if (action === "mock.export_obsidian")
        void run(async () => {
          if (!session?.review || (payload?.id && payload.id !== session.id))
            throw Error("请先选中已复盘的场次，再写入 Markdown。");
          await archive(session);
        });
    }
    window.addEventListener("seek:go", prefill);
    window.addEventListener("seek:action", action);
    return () => {
      window.removeEventListener("seek:go", prefill);
      window.removeEventListener("seek:action", action);
    };
  });
  async function run(job: () => Promise<unknown>) {
    if (busy || controller.current) return;
    lock(true);
    warn("");
    controller.current = new AbortController();
    try {
      await job();
    } catch (e) {
      warn(
        controller.current?.signal.aborted
          ? "已停止生成，已提交的回答仍可从历史记录继续。"
          : (e as Error).message,
      );
    } finally {
      lock(false);
      controller.current = null;
      work("");
      stream("");
    }
  }
  function update(s: Session) {
    view(s);
    const brief: Brief = {
      id: s.id,
      company: s.company,
      position: s.position,
      round: s.round,
      resumeVersion: s.resume.id,
      count: s.turns.filter((q) => q.answer).length,
      reviewed: s.review ? 1 : 0,
      limit: s.limit,
      updated: s.updated,
    };
    setHome((h) =>
      h
        ? { ...h, rows: [brief, ...h.rows.filter((row) => row.id !== s.id)] }
        : h,
    );
  }
  async function ai(s: Session, op: Operation) {
    const signal = controller.current!.signal;
    signal.throwIfAborted();
    work(tasks[op]);
    stream("");
    const output = await generate(s, op, selected, signal, stream);
    update(output);
    if (op !== "hint") anchor.current?.scrollTo({ top: 0 });
    return output;
  }
  function start(retryId?: string) {
    return run(async () => {
      const s = await request<Session>(
        "/api/mock/sessions",
        retryId
          ? { retryId }
          : { ...setup, resumeVersion: source, allowDraft: source === "draft" },
      );
      show(s);
      update(s);
      await ai(s, "question");
    });
  }
  function submit(end = false) {
    if (!session) return;
    void run(async () => {
      let s = session;
      if (ready && answer.trim()) {
        s = await save(session, "answer", { answer });
        update(s);
        write("");
      }
      while (s.turns.some((q) => q.answer && !q.assessment))
        s = await ai(s, "assess");
      await ai(
        s,
        end || (s.turns.length >= s.limit && s.turns.at(-1)?.answer)
          ? "review"
          : "question",
      );
    });
  }
  async function archive(s: Session) {
    if (!home) throw Error("归档目录尚未载入，请稍后重试。");
    const saved = await save(s, "export", { directory: home.folder });
    show(saved);
    update(saved);
  }
  function newSession() {
    show();
    selectSource("");
    setVersions(undefined);
    void loadVersions().catch((e) => warn(e.message));
  }
  function openHistory(id: string) {
    void run(async () =>
      read(await request<Session>("/api/mock/sessions/" + id)),
    );
  }
  const canStart =
    !!current && !!setup.company.trim() && !!setup.position.trim();
  return (
    <div className="interview" ref={anchor}>
      {reading && (
        <RecordView
          session={reading}
          close={() => read(undefined)}
          blocked={!!answer.trim() && session?.id !== reading.id}
          resume={() => {
            if (session?.id !== reading.id) show(reading);
            read(undefined);
          }}
        />
      )}
      <div className="iv-shell">
        <div className="iv-top">
          <div>
            <span className="iv-kicker">
              INTERVIEW　/　
              {session?.review ? "REVIEW" : session ? "LIVE" : "PREP"}
            </span>
            <h1>
              {session
                ? session.company + " · " + session.position
                : "模拟面试"}<i className="module-title-en">Interview</i>
            </h1>
          </div>
          <div className="iv-actions">
            {session && (
              <button disabled={busy} onClick={newSession}>
                新建面试
              </button>
            )}
            {task ? (
              <button
                className="iv-stop"
                onClick={() => controller.current?.abort()}
              >
                <Square size={14} />
                停止生成
              </button>
            ) : !session ? (
              <button
                className="iv-primary"
                disabled={!canStart || busy}
                onClick={() => start()}
              >
                开始面试 <ArrowRight size={17} />
              </button>
            ) : session.review ? (
              <>
                <button disabled={busy} onClick={() => start(session.id)}>
                  <RotateCcw size={16} />
                  复练
                </button>
                <button
                  className="iv-primary"
                  disabled={busy || !home}
                  onClick={() => run(() => archive(session))}
                >
                  <FileText size={16} />
                  {session.file ? "另存一份" : "写入 Markdown"}
                </button>
              </>
            ) : (
              <button
                className="iv-primary"
                disabled={busy || (!answered && !answer.trim())}
                onClick={() => submit(true)}
              >
                结束并生成复盘
              </button>
            )}
          </div>
        </div>
        {error && (
          <div className="iv-warning iv-row" role="alert">
            <span>{error}</span>
            <button onClick={() => warn("")}>知道了</button>
          </div>
        )}
        <div className="iv-grid">
          <div className="iv-main">
            {!session ? (
              <div className="iv-setup">
                <div className="iv-row">
                  <h2>目标岗位</h2>
                  <select
                    aria-label="从投递记录导入"
                    disabled={!jobs.length || busy}
                    value=""
                    onChange={(e) => {
                      const job = jobs.find(
                        (j) => j.id === Number(e.target.value),
                      );
                      if (job) configure({ ...setup, ...fields(job) });
                    }}
                  >
                    <option value="">
                      {jobs.length ? "从投递记录导入" : "暂无投递记录"}
                    </option>
                    {jobs.map((j) => (
                      <option key={j.id} value={j.id}>
                        {j.company} · {j.position}
                      </option>
                    ))}
                  </select>
                </div>
                <fieldset disabled={busy} className="iv-fields">
                  <label>
                    公司
                    <input
                      value={setup.company}
                      maxLength={100}
                      placeholder="公司名称"
                      onChange={(e) =>
                        configure({ ...setup, company: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    岗位
                    <input
                      value={setup.position}
                      maxLength={120}
                      placeholder="目标职位"
                      onChange={(e) =>
                        configure({ ...setup, position: e.target.value })
                      }
                    />
                  </label>
                  <label className="iv-wide">
                    职位描述 · JD
                    <textarea
                      maxLength={18000}
                      rows={5}
                      value={setup.jd}
                      placeholder="粘贴岗位职责、任职要求。不填时根据简历和职位提问。"
                      onChange={(e) =>
                        configure({ ...setup, jd: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    面试轮次
                    <select
                      value={setup.round}
                      onChange={(e) =>
                        configure({ ...setup, round: e.target.value })
                      }
                    >
                      {rounds.map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    提问数量
                    <select
                      value={setup.limit}
                      onChange={(e) =>
                        configure({ ...setup, limit: Number(e.target.value) })
                      }
                    >
                      {[1, 3, 5, 8, 10, 12].map((v) => (
                        <option key={v} value={v}>
                          {v} 题
                        </option>
                      ))}
                    </select>
                  </label>
                </fieldset>
                <div className="iv-binding">
                  <div className="iv-row">
                    <h3>面试简历</h3>
                    {current && badge(current, bound?.createdAt)}
                  </div>
                  {versions?.latest_confirmed_version_id ? (
                    <label>
                      选择已确认版本
                      <select
                        disabled={busy}
                        value={source}
                        onChange={(e) => selectSource(e.target.value)}
                      >
                        {versions.versions.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.id} · {date(v.createdAt)}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : !versions ? (
                    <p>正在读取简历…</p>
                  ) : (
                    <div className="iv-warning">
                      <div className="iv-row">
                        <span>
                          尚无定稿，请先确认简历。
                          {versions.hasDraft
                            ? "也可明确选择本次使用草稿。"
                            : ""}
                        </span>
                        <button
                          disabled={busy}
                          onClick={() => {
                            sessionStorage.setItem(
                              "seek:mock",
                              JSON.stringify(fields(setup)),
                            );
                            navigate(0);
                          }}
                        >
                          去简历工坊 ↗
                        </button>
                      </div>
                      {versions.hasDraft && (
                        <label className="iv-check">
                          <input
                            type="checkbox"
                            checked={source === "draft"}
                            disabled={busy}
                            onChange={(e) =>
                              selectSource(e.target.checked ? "draft" : "")
                            }
                          />
                          仅本次允许使用未确认草稿
                        </label>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <>
                <div className="iv-row iv-meta">
                  <span>
                    {session.round}　{answered} / {session.limit} 已回答
                  </span>
                  {badge(session.resume.id, session.resume.createdAt)}
                </div>
                {session.archiveError && (
                  <div className="iv-warning iv-row" role="alert">
                    <span>{session.archiveError}</span>
                    <button
                      disabled={busy}
                      onClick={() =>
                        run(async () => update(await save(session, "archive")))
                      }
                    >
                      重试归档
                    </button>
                  </div>
                )}
                {session.file && (
                  <div className="iv-success">
                    <p>已归档 · {session.file}</p>
                    <div className="iv-actions">
                      <button
                        disabled={busy}
                        onClick={() =>
                          run(async () => {
                            await save(session, "open");
                          })
                        }
                      >
                        <FolderOpen size={15} />
                        打开目录
                      </button>
                    </div>
                  </div>
                )}
                {session.review ? (
                  review(session)
                ) : (
                  <>
                    {task && (
                      <p className="iv-working" role="status">
                        {task}…
                      </p>
                    )}
                    {ready ? (
                      <div className="iv-question">
                        <span className="iv-kicker">
                          Q {String(session.turns.length).padStart(2, "0")}
                        </span>
                        <h2>{last!.question}</h2>
                        {last?.hint && (
                          <p className="iv-warning">{last.hint}</p>
                        )}
                        {text && task === tasks.hint && <p>{text}</p>}
                        <textarea
                          aria-label="我的回答"
                          rows={6}
                          maxLength={6000}
                          value={answer}
                          disabled={busy}
                          onChange={(e) => write(e.target.value)}
                          onKeyDown={(e) => {
                            if (
                              !e.nativeEvent.isComposing &&
                              (e.ctrlKey || e.metaKey) &&
                              e.key === "Enter" &&
                              answer.trim()
                            )
                              submit();
                          }}
                          placeholder="按自己的经历回答。Ctrl + Enter 提交，普通回车换行。"
                        />
                        <div className="iv-actions">
                          {!last?.hint && (
                            <button
                              disabled={busy}
                              onClick={() => run(() => ai(session, "hint"))}
                            >
                              <Lightbulb size={15} />
                              给我提示
                            </button>
                          )}
                          <button
                            className="iv-primary"
                            disabled={busy || !answer.trim()}
                            onClick={() => submit()}
                          >
                            {session.turns.length === session.limit
                              ? "提交并复盘"
                              : "提交回答"}
                            <ArrowRight size={16} />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="iv-question">
                        <h2>
                          {text ||
                            (atLimit
                              ? "本轮回答已保存。"
                              : answered
                                ? "回答已保存。"
                                : "已锁定简历。")}
                        </h2>
                        {!busy && (
                          <div className="iv-actions">
                            <button
                              className="iv-primary"
                              onClick={() => submit()}
                            >
                              {atLimit
                                ? "生成复盘"
                                : answered
                                  ? "继续追问"
                                  : "生成第一题"}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                    {answered > 0 && (
                      <div className="iv-records">
                        <h3>问答记录</h3>
                        {session.turns.map(
                          (q, i) =>
                            q.answer && (
                              <details key={i} open={i === answered - 1}>
                                <summary>
                                  第 {i + 1} 题 · {q.intent}
                                  {q.assessment &&
                                    " · " + q.assessment.score + " / 100"}
                                </summary>
                                <strong>{q.question}</strong>
                                <p>{q.answer}</p>
                                {q.assessment && (
                                  <>
                                    <p>
                                      <strong>AI 评价　</strong>
                                      {q.assessment.evidence}
                                    </p>
                                    <p>
                                      <strong>参考答案　</strong>
                                      {q.assessment.reference}
                                    </p>
                                    <p>
                                      <strong>改进建议　</strong>
                                      {q.assessment.next}
                                    </p>
                                  </>
                                )}
                              </details>
                            ),
                        )}
                      </div>
                    )}
                  </>
                )}
                <details>
                  <summary>查看本场材料</summary>
                  <p>{session.jd || "未提供 JD"}</p>
                  <p>{session.resume.text || session.resume.source}</p>
                  {session.resume.ledger && <p>{session.resume.ledger}</p>}
                </details>
              </>
            )}
          </div>
          <div className="iv-rail">
            <div className="iv-intent">
              <img src="/landmark-1.webp" alt="" />
              <div>
                <h3>
                  <Mic size={16} />
                  {session?.review
                    ? "复练方向"
                    : ready
                      ? "本轮考察"
                      : "面试安排"}
                </h3>
                <p>
                  {session?.review
                    ? "换场景验证本次没有讲清的证据。"
                    : ready
                      ? last!.intent
                      : "提交后逐题评分，结束后自动将完整复盘存入项目 History 文件夹。"}
                </p>
              </div>
            </div>
            {!session?.review && (
              <div className="iv-model">
                <h3>面试模型</h3>
                <ModelPicker
                  current={selected}
                  busy={busy}
                  apply={onChoice ?? override}
                />
              </div>
            )}
            {home && (
              <Destination home={home} disabled={busy} refresh={refresh} />
            )}
            <div className="iv-history">
              <h3>
                <Clock3 size={16} />
                面试记录 · {home?.rows.length ?? 0}
              </h3>
              {!!home && home.rows.length > 4 && (
                <input
                  type="search"
                  placeholder="搜索公司或岗位"
                  value={filter}
                  aria-label="搜索面试记录"
                  onChange={(e) => search(e.target.value)}
                />
              )}
              {!rows.length && (
                <p>{filter ? "没有匹配的场次" : "还没有面试记录"}</p>
              )}
              {rows.map((r) => (
                <button
                  disabled={busy}
                  data-current={session?.id === r.id}
                  key={r.id}
                  onClick={() => openHistory(r.id)}
                >
                  <strong>
                    {r.company} · {r.position}
                  </strong>
                  <span>
                    {date(r.updated)}{" "}
                    {new Date(r.updated).toLocaleTimeString("zh-CN", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                    　{r.round}　
                    {r.reviewed ? "已复盘" : r.count + "/" + r.limit}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
