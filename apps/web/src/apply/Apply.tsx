import { useEffect, useState, useRef } from "react";
import { ArrowUpRight, Pin, Plus, Search, X, Pencil } from "lucide-react";
import {
  context,
  groups,
  type Platform,
  type Portal,
  type Tools,
} from "./common";
import { usePortals } from "./usePortals";
import { Outreach } from "./Outreach";
import "./apply.css";
const empty: Portal = {
  id: "",
  name: "",
  city: "",
  site: "",
  mark: "",
  icon: null,
  deadline: "",
  group: 0,
  pinned: false,
  referral: "",
};
const panes = ["官网矩阵", "Boss直聘", "实习僧"] as const;
export function Apply() {
  const [tab, setTab] = useState<(typeof panes)[number]>("官网矩阵");
  const [locked, lock] = useState(false);
  const [busy, working] = useState(""),
    [note, tell] = useState("");
  const pending = useRef<AbortController | null>(null);
  const [incoming, receive] = useState<{
    action: string;
    payload?: { text?: string };
  }>();
  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const action = (e: Event) => {
      const d = (e as CustomEvent).detail;
      if (
        !["apply.prepare_greeting", "apply.cua_send"].includes(d?.action) ||
        locked ||
        pending.current
      )
        return;
      setTab((t) => (t === "官网矩阵" ? "Boss直聘" : t));
      receive(d);
    };
    window.addEventListener("seek:action", action);
    return () => window.removeEventListener("seek:action", action);
  }, [locked]);
  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    frame.current?.scrollTo(0, 0);
  }, [tab]);
  const run: Tools["run"] = async (label, fn) => {
    if (pending.current) return;
    const c = (pending.current = new AbortController());
    working(label);
    tell("");
    try {
      const done = await fn(c.signal);
      if (done) tell(done);
    } catch (e) {
      tell(
        c.signal.aborted
          ? "已取消"
          : e instanceof Error
            ? e.message
            : "操作失败，请重试。",
      );
    } finally {
      working("");
      pending.current = null;
    }
  };
  const tools = { run, busy, tell };
  return (
    <div className="ap" ref={frame}>
      <div className="ap-top">
        <h1>
          投递发射台 <i>Launchpad</i>
        </h1>
        <nav aria-label="投递平台">
          {panes.map((p) => (
            <button
              key={p}
              disabled={!!busy || locked}
              aria-pressed={tab === p}
              onClick={() => {
                tell("");
                setTab(p);
              }}
            >
              {p}
            </button>
          ))}
        </nav>
      </div>
      {(note || busy) && (
        <div className="ap-msg" role="status">
          {busy || note}
          {busy ? (
            (busy === "岗位检索中…" || busy.startsWith("AI ")) && (
              <button onClick={() => pending.current?.abort()}>取消</button>
            )
          ) : (
            <button aria-label="关闭提示" onClick={() => tell("")}>
              <X />
            </button>
          )}
        </div>
      )}
      {tab === "官网矩阵" ? (
        <Portals {...tools} />
      ) : (
        <Outreach
          {...tools}
          platform={tab as Platform}
          incoming={incoming}
          clear={() => receive(undefined)}
          lock={lock}
        />
      )}
    </div>
  );
}
function Portals({ run, busy, tell }: Tools) {
  const { list, error, saveList } = usePortals();
  const [query, q] = useState(""),
    [group, g] = useState("");
  const [draft, edit] = useState<Portal>(),
    [remove, del] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    context({ platform: "官网" });

  }, []);
  function choose(p?: Portal) {
    edit(p);
    del(false);
    if (p)
      requestAnimationFrame(() =>
        panel.current?.scrollIntoView({ block: "start" }),
      );
  }
  const match = list.filter((p) => {
    return (
      (!group || String(p.group) === group) &&
      [p.name, p.mark, p.site]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase().trim())
    );
  });
  const save = (p: Portal, pin = false) =>
    run("保存中…", async () => {
      await saveList("companies", p);
      if (!pin) choose();
      if (pin && draft?.id === p.id) edit({ ...draft, pinned: p.pinned });
    });
  return (
    <>
      {error && <p role="alert">{error}</p>}
      <div className="ap-tools">
        <label className="ap-search">
          <Search size={17} />
          <input
            aria-label="搜索企业"
            value={query}
            onChange={(e) => q(e.target.value)}
            placeholder="搜索企业、域名"
          />
        </label>
        <button
          className="ap-main"
          disabled={!!busy}
          onClick={() => choose({ ...empty, group: Number(group) })}
        >
          <Plus />
          新增企业
        </button>
      </div>
      <div className="ap-filters">
        {["全部", ...groups].map((v, i) => (
          <button
            key={v}
            aria-pressed={group === (i ? String(i - 1) : "")}
            onClick={() => g(i ? String(i - 1) : "")}
          >
            {v}
          </button>
        ))}
        <small>
          {match.length} / {list.length} 家
        </small>
      </div>
      {draft && (
        <div className="ap-box ap-editor" ref={panel}>
          <div className="ap-actions">
            <h2>{draft.id ? draft.name : "新增企业"}</h2>
            {draft.id && (
              <a
                target="_blank"
                rel="noreferrer"
                href={"https://" + list.find((p) => p.id === draft.id)?.site}
              >
                浏览器直达 <ArrowUpRight />
              </a>
            )}
            <button
              aria-label="关闭企业详情"
              disabled={!!busy}
              onClick={() => choose()}
            >
              <X />
            </button>
          </div>
          <fieldset disabled={!!busy}>
            <div className="ap-form">
              {(["name", "site"] as const).map((k, i) => (
                <label key={k}>
                  {["企业名称", "招聘官网"][i]}
                  <input
                    type="text"
                    value={draft[k]}
                    onChange={(e) => edit({ ...draft, [k]: e.target.value })}
                  />
                </label>
              ))}
              <label>
                赛道
                <select
                  value={draft.group}
                  onChange={(e) => edit({ ...draft, group: +e.target.value })}
                >
                  {groups.map((n, i) => (
                    <option value={i} key={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="ap-actions">
              {draft.id && (
                <button
                  className="ap-warn"
                  onClick={() =>
                    remove
                      ? run("移除中…", async () => {
                          await saveList("companies/delete", { id: draft.id });
                          choose();
                        })
                      : del(true)
                  }
                >
                  {remove ? "确认移除企业，保留投递记录" : "移除企业"}
                </button>
              )}
              <button className="ap-main" onClick={() => save(draft)}>
                保存企业
              </button>
            </div>
          </fieldset>
        </div>
      )}
      {!match.length && (
        <p className="ap-empty">没有匹配的企业。试试其他关键词或赛道。</p>
      )}
      {groups.map((title, i) => {
        const entries = match.filter((p) => p.group === i);
        return entries.length ? (
          <section key={title}>
            <h2>
              <em>0{i + 1}</em>
              {title}
              <small>{entries.length}</small>
            </h2>
            <div className="ap-wall">
              {entries.map((p) => (
                <article key={p.id} data-selected={draft?.id === p.id}>
                  <a
                    className="ap-site"
                    href={"https://" + p.site}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={"打开招聘官网 · " + p.name}
                  >
                    {p.icon != null ? (
                      <img
                        width="42"
                        height="42"
                        alt=""
                        src={"/brands/" + p.icon + ".png?v=2"}
                      />
                    ) : (
                      <b>{p.mark}</b>
                    )}
                    <span>
                      <strong>{p.name}</strong>
                      <small>{p.site}</small>
                    </span>
                    <ArrowUpRight />
                  </a>
                  <div className="ap-actions">
                    <button
                      disabled={!!busy}
                      title={p.pinned ? "取消置顶" : "置顶"}
                      aria-pressed={p.pinned}
                      onClick={() => save({ ...p, pinned: !p.pinned }, true)}
                    >
                      <Pin />
                    </button>
                    <button
                      disabled={!!busy}
                      aria-label={"编辑企业 · " + p.name}
                      title="编辑企业"
                      onClick={() => choose(p)}
                    >
                      <Pencil />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        ) : null;
      })}
    </>
  );
}
