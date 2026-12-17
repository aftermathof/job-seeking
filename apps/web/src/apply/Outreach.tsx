import { searchURL } from "./search";
import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Clipboard,
  ImageUp,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { ask, navigate } from "../workbench";
import {
  api,
  context,
  imageUrl,
  untrusted,
  type Config,
  type Job,
  type Plan,
  type Platform,
  type Status,
  type Tools,
} from "./common";

type Props = Tools & {
  platform: Platform;
  incoming?: { action: string; payload?: { text?: string } };
  clear: () => void;
  lock: (b: boolean) => void;
};
export function Outreach({
  platform,
  busy,
  tell,
  run,
  incoming,
  clear,
  lock,
}: Props) {
  const [cfg, load] = useState<Config>(),
    [info, status] = useState<Status>();
  const [term, type] = useState(""),
    [selected, pick] = useState<number[]>([]),
    [draft, edit] = useState<Job>(),
    [index, idx] = useState(-1);
  const [attach, include] = useState(false),
    [plan, preview] = useState<Plan>();
  const [report, show] = useState(""),
    [dirty, mark] = useState(false);
  const panel = useRef<HTMLDivElement>(null),
    upload = useRef<HTMLInputElement>(null);
  const running = useRef(false);
  const newJob = {
    platform,
    company: "",
    position: "",
    url: "",
    jd: "",
    recruiter: "",
  };
  useEffect(() => {
    const controller = new AbortController();
    api<Config>("config", undefined, controller.signal)
      .then(load)
      .catch((e) => !controller.signal.aborted && tell(e.message));
    const stop = () => {
      if (running.current)
        void fetch("/api/apply/stop", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
          keepalive: true,
        }).catch(() => {});
    };
    window.addEventListener("pagehide", stop);
    return () => {
      controller.abort();
      window.removeEventListener("pagehide", stop);
      stop();
    };
  }, []);
  useEffect(() => {
    pick([]);
    edit(undefined);
    preview(undefined);
    show("");
    type("");
  }, [platform]);
  useEffect(() => {
    const controller = new AbortController();
    let timer: number;
    async function poll() {
      try {
        const s = await api<Status>("status", undefined, controller.signal);
        status(s);
        lock(s.busy || s.launching);
        running.current = s.busy;
      } catch {
        if (!controller.signal.aborted)
          tell("无法获取队列状态，请核对本机服务。");
      }
      if (!controller.signal.aborted)
        timer = window.setTimeout(poll, running.current ? 900 : 3600);
    }
    void poll();
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, []);
  useEffect(() => {
    context({
      platform,
      job: draft ?? cfg?.jobs[selected[0]],
      selected: selected.length,
    });
  }, [platform, draft, selected, cfg]);
  useEffect(() => {
    if (!cfg || !incoming || info?.busy || busy) return;
    clear();
    if (
      incoming.action === "apply.prepare_greeting" &&
      incoming.payload?.text
    ) {
      template({ text: incoming.payload.text.slice(0, 1500) });
      tell("已填入话术草稿，请核对保存。");
    } else if (selected.length) prepare();
    else tell("请先勾选岗位，然后预览。");
  }, [incoming, cfg, info?.busy, busy]);
  if (!cfg) return <p className="ap-empty">正在读取本地投递资料…</p>;
  const data = cfg,
    t = data.templates[data.selected];
  const jobs = data.jobs
    .map((j, i) => ({ j, i }))
    .filter(({ j }) => j.platform === platform);
  const current = draft ?? data.jobs[selected[0]];
  const active = !!info?.busy || !!info?.launching;
  const patch = (changes: Partial<Config>) => {
    load({ ...data, ...changes });
    mark(true);
    preview(undefined);
  };
  const template = (v: Partial<typeof t>) =>
    patch({
      templates: data.templates.map((a) => (a === t ? { ...a, ...v } : a)),
    });
  const write = async (v = data) => {
    const saved = await api<Config>("config", v);
    load(saved);
    mark(false);
    preview(undefined);
    return saved;
  };
  function persist(v = data) {
    run("保存中…", async () => {
      await write(v);
      return "已保存到本机。";
    });
  }
  function words() {
    const group = [
      ...new Set(
        term
          .split(/[,，、;\n；]/)
          .map((w) => w.trim())
          .filter(Boolean),
      ),
    ].filter((w) => !data.keywords.some((k) => k.word === w));
    if (!group.length) return;
    if (data.keywords.length + group.length > 20)
      return tell("关键词上限 20 个。");
    patch({
      keywords: [
        ...data.keywords,
        ...group.map((word) => ({ word, active: true })),
      ],
    });
    type("");
  }
  function image(v: { latest?: boolean; remove?: boolean; file?: File }) {
    run("处理截图中…", async () => {
      let body: object = v;
      if (v.file) {
        if (v.file.size > 8 * 1024 * 1024) throw Error("截图不能超过 8 MB。");
        const reader = new FileReader();
        body = await new Promise((resolve, reject) => {
          reader.onload = () =>
            resolve({ data: String(reader.result).split(",")[1] });
          reader.onerror = () => reject(Error("无法读取图片。"));
          reader.readAsDataURL(v.file!);
        });
      }
      const result = await api<{ image: string }>("image", body);
      load({ ...data, ...result });
      include(!!result.image);
      preview(undefined);
    });
  }
  function ai(greeting: boolean) {
    run(
      greeting ? "AI 正在撰写招呼语…" : "AI 正在分析匹配度…",
      async (signal) => {
        const resume = await api<{ text: string }>("resume", {});
        const prompt = greeting
          ? "请用中文写 80–160 字招聘平台招呼语，直接给出单段正文。仅使用简历已证实事实，不得虚构。使用 {岗位} 代替岗位，{公司} 代替公司。"
          : "基于已确认简历和岗位，简短分析匹配证据和能力缺口，缺失信息标注待确认。";
        const result = await ask(
          greeting ? "great-resume" : "job-match",
          prompt +
            untrusted({
              resume: resume.text,
              job: current,
              keywords: data.keywords.filter((k) => k.active),
            }),
          { signal },
        );
        if (greeting) {
          if (result.length > 1500 || !result.trim())
            throw Error("生成的内容不是简短招呼语，请重试。");
          template({ text: result.trim() });
          return "话术已更新，请核对事实再保存。";
        } else show(result);
      },
    );
  }
  function prepare() {
    run("准备预览中…", async () => {
      await write();
      const p = await api<Plan>("preview", { indices: selected, attach });
      preview(p);
      requestAnimationFrame(() =>
        panel.current?.scrollIntoView({ block: "start" }),
      );
    });
  }
  function dispatch(route: string, payload: object = {}) {
    run(route === "prepare" ? "打开 CUA 窗口中…" : "正在处理…", async () => {
      if (route === "send") {
        running.current = true;
        lock(true);
      }
      const s = await api<Status>(route, payload).catch(async (error) => {
        if (route === "send") {
          await api("stop", {}).catch(() => {});
          lock(false);
          running.current = false;
        }
        throw error;
      });
      running.current = s.busy;
      status(s);
      lock(s.busy);
      if (route === "send" || route === "close") preview(undefined);
      if (route === "prepare" && plan) {
        preview(await api<Plan>("preview", { indices: selected, attach }));
      }
    });
  }
  const stop = () =>
    api<Status>("stop", {})
      .then(status)
      .catch(() => tell("未收到急停回执，请立即切出 CUA 窗口。"));
  return (
    <>
      <div className="ap-queue">
        <span>
          <strong>{info?.busy ? "队列执行中" : platform}</strong>
          {selected.length > 0 && <> · 已选 {selected.length} 个岗位</>}
        </span>
        {info?.busy ? (
          <button className="ap-warn" onClick={stop}>
            立即急停
          </button>
        ) : (
          <>
            <button
              className="ap-lite"
              disabled={!!busy || active}
              onClick={() => persist()}
            >
              {dirty ? "保存更改" : "保存配置"}
            </button>
            <button
              className="ap-main"
              disabled={!!busy || active || !selected.length}
              onClick={prepare}
            >
              预览发送
            </button>
          </>
        )}
      </div>
      {info?.message && (
        <p role="status" className="ap-tip">
          {info.message}
        </p>
      )}
      {plan && (
        <div ref={panel} className="ap-box ap-editor">
          <div className="ap-actions">
            <h2>核对收件人与消息</h2>
            <button aria-label="关闭预览" onClick={() => preview(undefined)}>
              <X />
            </button>
          </div>
          {plan.items.map(({ job, text }, i) => (
            <div key={i} className="ap-preview">
              <h3>
                {i + 1} · {job.platform} / {job.company} / {job.position} /{" "}
                {job.recruiter || "未指定招聘人"}
              </h3>
              <p>{text}</p>
            </div>
          ))}
          {plan.image ? (
            <a href={imageUrl(plan.image)} target="_blank" rel="noreferrer">
              <img
                alt="随每条消息发送的简历截图"
                height="180"
                src={imageUrl(plan.image)}
              />
            </a>
          ) : (
            <small>本批次只发送文字。</small>
          )}
          <p>
            请先在 CUA 窗口登录，打开首个聊天，让其他会话在列表中可见。确认后 9
            秒内切回首个会话。每条间隔 12–17
            秒，自动匹配列表中的唯一会话。找不到时请在间隔内手动切到下一位。无法核对标题和输入框时停止。切出窗口或点击急停可阻止后续操作。
          </p>
          <div className="ap-actions">
            <button
              disabled={active || !!busy}
              onClick={() => {
                preview(undefined);
                dispatch("prepare", { platform });
              }}
            >
              {info?.ready ? "重开 CUA 并重新预览" : "打开 CUA 并重新预览"}
            </button>
            <button
              className="ap-main"
              disabled={
                active ||
                !!busy ||
                info?.ready !== platform ||
                plan.items.some((x) => !x.job.recruiter)
              }
              onClick={() =>
                dispatch("send", { token: plan.token, confirm: true })
              }
            >
              确认发送 {plan.items.length} 条
            </button>
          </div>
          {plan.items.some((x) => !x.job.recruiter) && (
            <small>发送前需编辑岗位，补全聊天标题里的招聘人名称。</small>
          )}
        </div>
      )}
      <fieldset disabled={!!busy || active}>
        <div className="ap-columns">
          <div>
            <div className="ap-box">
              <div className="ap-actions">
                <h2>岗位检索</h2>
              </div>
              <div className="ap-tools">
                <input
                  aria-label="岗位关键词"
                  value={term}
                  onChange={(e) => type(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing)
                      words();
                  }}
                  placeholder="多个关键词用逗号分隔，回车添加"
                />
                <button onClick={words}>
                  <Plus />
                  添加
                </button>
              </div>
              <div className="ap-chips">
                {data.keywords.map((k) => (
                  <span key={k.word} data-on={k.active}>
                    <button
                      aria-pressed={k.active}
                      onClick={() =>
                        patch({
                          keywords: data.keywords.map((v) =>
                            v === k ? { ...v, active: !v.active } : v,
                          ),
                        })
                      }
                    >
                      {k.word}
                    </button>
                    <button
                      aria-label={"移除 " + k.word}
                      onClick={() =>
                        patch({
                          keywords: data.keywords.filter((v) => v !== k),
                        })
                      }
                    >
                      <X />
                    </button>
                  </span>
                ))}
              </div>
              <label>
                城市
                <input
                  value={data.city}
                  placeholder="深圳"
                  onChange={(e) => patch({ city: e.target.value })}
                />
              </label>
              <div className="ap-actions">
                {data.keywords
                  .filter((k) => k.active)
                  .map((k) => (
                    <a
                      key={k.word}
                      target="_blank"
                      rel="noopener noreferrer"
                      href={searchURL(platform, k.word, data.city)}
                    >
                      <Search />
                      {k.word}
                    </a>
                  ))}
              </div>
              <small>
                点击带放大镜的关键词，在浏览器查看职位。选好岗位后手动收录。
              </small>
            </div>
            <div className="ap-actions">
              <h2>
                已收录 <small>{jobs.length}</small>
              </h2>
              <button
                className="ap-lite"
                onClick={() => {
                  edit(newJob);
                  idx(-1);
                  show("");
                }}
              >
                <Plus />
                手动收录
              </button>
            </div>
            {draft && (
              <div className="ap-box">
                <div className="ap-form">
                  {(["company", "position", "recruiter"] as const).map(
                    (k, i) => (
                      <label key={k}>
                        {["公司", "岗位", "招聘人"][i]}
                        <input
                          value={draft[k]}
                          onChange={(e) =>
                            edit({ ...draft, [k]: e.target.value })
                          }
                        />
                      </label>
                    ),
                  )}
                </div>
                <label>
                  平台岗位链接
                  <input
                    value={draft.url}
                    placeholder="https://"
                    onChange={(e) => edit({ ...draft, url: e.target.value })}
                  />
                </label>
                <label>
                  职位描述
                  <textarea
                    rows={4}
                    maxLength={5000}
                    placeholder="粘贴 JD 或补充岗位要求"
                    value={draft.jd}
                    onChange={(e) => edit({ ...draft, jd: e.target.value })}
                  />
                </label>
                <div className="ap-actions">
                  {index !== -1 && (
                    <button
                      className="ap-warn"
                      onClick={() =>
                        run("移除中…", async () => {
                          await write({
                            ...data,
                            jobs: data.jobs.filter((_, i) => i !== index),
                          });
                          pick([]);
                          edit(undefined);
                        })
                      }
                    >
                      移除岗位
                    </button>
                  )}
                  <button onClick={() => edit(undefined)}>取消</button>
                  <button onClick={() => ai(false)}>匹配分析</button>
                  <button
                    className="ap-main"
                    disabled={!draft.company.trim() || !draft.position.trim()}
                    onClick={() =>
                      run("保存中…", async () => {
                        const jobs = [...data.jobs];
                        jobs[index === -1 ? jobs.length : index] = draft;
                        await write({ ...data, jobs });
                        edit(undefined);
                      })
                    }
                  >
                    保存岗位
                  </button>
                </div>
                {report && <p className="ap-preview">{report}</p>}
              </div>
            )}
            {!jobs.length && !draft && (
              <p className="ap-empty">手动收录的岗位会保存在这里。</p>
            )}
            {jobs.map(({ j, i }) => (
              <div className="ap-job" key={i}>
                <label>
                  <input
                    type="checkbox"
                    checked={selected.includes(i)}
                    onChange={(e) => {
                      pick(
                        e.target.checked
                          ? [...selected, i]
                          : selected.filter((v) => v !== i),
                      );
                      preview(undefined);
                    }}
                  />
                  <span>
                    {j.position}
                    <small>
                      {j.company} · {j.recruiter || "未指定招聘人"}
                    </small>
                  </span>
                </label>
                {j.url && (
                  <a
                    aria-label="平台岗位链接"
                    href={j.url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <ArrowUpRight />
                  </a>
                )}
                <button
                  onClick={() =>
                    navigate(1, {
                      company: j.company,
                      position: j.position,
                      jd: j.jd,
                    })
                  }
                >
                  模拟面试
                </button>
                <button
                  aria-label={"编辑 " + j.position}
                  onClick={() => {
                    edit(j);
                    idx(i);
                    show("");
                    requestAnimationFrame(() =>
                      document
                        .querySelector(".ap-columns textarea")
                        ?.scrollIntoView({ block: "center" }),
                    );
                  }}
                >
                  <Pencil />
                </button>
              </div>
            ))}
          </div>
          <div>
            <div className="ap-box">
              <div className="ap-actions">
                <h2>招呼语</h2>
                <button
                  title="删除话术"
                  disabled={data.templates.length === 1}
                  onClick={() =>
                    patch({
                      templates: data.templates.filter((a) => a !== t),
                      selected: 0,
                    })
                  }
                >
                  <Trash2 />
                </button>
                <button
                  onClick={() =>
                    patch({
                      templates: [
                        ...data.templates,
                        { label: "新话术", text: "" },
                      ],
                      selected: data.templates.length,
                    })
                  }
                >
                  <Plus />
                  新增
                </button>
              </div>
              <div className="ap-tools">
                <select
                  aria-label="当前话术"
                  value={data.selected}
                  onChange={(e) => patch({ selected: +e.target.value })}
                >
                  {data.templates.map((v, i) => (
                    <option key={i} value={i}>
                      {v.label}
                    </option>
                  ))}
                </select>
                <input
                  aria-label="话术名称"
                  value={t.label}
                  onChange={(e) => template({ label: e.target.value })}
                />
              </div>
              <textarea
                aria-label="话术正文"
                value={t.text}
                rows={5}
                maxLength={1500}
                onChange={(e) => template({ text: e.target.value })}
              />
              <small>
                自动替换 {"{公司} {岗位} {HR}"} · {t.text.length} 字
              </small>
              <div className="ap-actions">
                <button
                  onClick={() =>
                    run("复制中…", async () => {
                      await navigator.clipboard.writeText(t.text);
                      return "已复制话术。";
                    })
                  }
                >
                  <Clipboard />
                  复制
                </button>
                <button className="ap-lite" onClick={() => ai(true)}>
                  从定稿生成
                </button>
              </div>
            </div>
            <div className="ap-box">
              <div className="ap-actions">
                <h2>简历截图</h2>
                <button
                  className="ap-lite"
                  onClick={() => image({ latest: true })}
                >
                  使用最新定稿
                </button>
              </div>
              <input
                hidden
                ref={upload}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) image({ file });
                  e.target.value = "";
                }}
              />
              <button
                className="ap-drop"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const file = e.dataTransfer.files[0];
                  if (file && !active && !busy) image({ file });
                }}
                onClick={() => upload.current?.click()}
              >
                {data.image ? (
                  <img alt="当前简历截图" src={imageUrl(data.image)} />
                ) : (
                  <ImageUp />
                )}
                {data.image ? "拖入或点击替换" : "拖入或点击上传 · 8 MB 以内"}
              </button>
              {data.image && (
                <div className="ap-actions">
                  <label>
                    <input
                      type="checkbox"
                      checked={attach}
                      onChange={(e) => {
                        include(e.target.checked);
                        preview(undefined);
                      }}
                    />{" "}
                    附带截图
                  </label>
                  <a
                    target="_blank"
                    rel="noreferrer"
                    href={imageUrl(data.image)}
                  >
                    查看原图
                  </a>
                  <button onClick={() => image({ remove: true })}>移除</button>
                </div>
              )}
            </div>
            <div className="ap-box">
              <h2>CUA 会话</h2>
              <small>
                使用独立临时窗口，需手动登录。请先保存配置，再打开聊天并预览。切换窗口前请自行保留未发草稿。
              </small>
              <div className="ap-actions">
                {info?.ready && (
                  <button onClick={() => dispatch("close")}>关闭会话</button>
                )}
                <button
                  className="ap-lite"
                  onClick={() => dispatch("prepare", { platform })}
                >
                  {info?.ready ? "重开窗口" : "打开 CUA"}
                </button>
              </div>
              <h3>最近发送</h3>
              {info?.history.length ? (
                info.history.map((h) => (
                  <p key={h.created}>
                    {h.job.company} · {h.state}
                    <small>
                      {new Date(h.created).toLocaleString()} · {h.detail}
                    </small>
                  </p>
                ))
              ) : (
                <small>暂无发送记录</small>
              )}
            </div>
          </div>
        </div>
      </fieldset>
    </>
  );
}
