import { moduleAt, modulePaths, moduleUrl } from "../../routes";
import {
  Component,
  type ReactNode,
  lazy,
  Suspense,
  useLayoutEffect,
  useEffect,
  useRef,
  useState,
} from "react";
import { createRoot } from "react-dom/client";
import {
  History,
  Plus,
  Trash2,
  ArrowUp,
  PanelRightClose,
  Sailboat,
  Square,
} from "lucide-react";
import { desktop, dragHeader, HistoryButtons, WindowButtons } from "./Desktop";
import { Sea, names } from "./Sea";
import { Dive } from "./Dive";
import { AiOrb } from "./AiOrb";
import { Advice, prepareSuggestion } from "./Advice";
import { archive, useHistory, materials, type Message } from "./copilot";
import { stream } from "./workbench";
import "./style.css";
import "./ocean.css";
import "./chat-context.css";
import { ModelPicker } from "./ModelPicker";
import { defaults, type Engine, type Choice } from "../../models";

type Settings = {
  chat: Engine;
  mock: Engine;
  choices?: Partial<Record<"chat" | "mock", Choice>>;
  reduced: boolean;
};
// Reload keeps the current module, including entries created by pushState.
const navigation = performance.getEntriesByType("navigation")[0] as
  | PerformanceNavigationTiming
  | undefined;
if (navigation?.type !== "reload" && (desktop || history.state?.workbench))
  history.replaceState(null, "", "/");

class ModuleBoundary extends Component<
  { children: ReactNode; scene: string },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="module-loading" role="alert">
        {this.props.scene}加载失败。可切换到其他模块，或{" "}
        <button className="module-reload" onClick={() => location.reload()}>
          重新加载
        </button>
      </div>
    );
  }
}

// Vite replaces hashed chunks on rebuild. Recover once if a still-open tab references a removed chunk.
window.addEventListener("vite:preloadError", () => {
  const key = "seek:last-chunk-reload";
  if (Date.now() - Number(sessionStorage.getItem(key) || 0) < 30000) return;
  sessionStorage.setItem(key, String(Date.now()));
  location.reload();
});

const Resume = lazy(() =>
  import("./resume/Resume").then((m) => ({ default: m.Resume })),
);
const Mock = lazy(() =>
  import("./mock/Mock").then((m) => ({ default: m.Mock })),
);
const Apply = lazy(() =>
  import("./apply/Apply").then((m) => ({ default: m.Apply })),
);
const Radar = lazy(() =>
  import("./radar/Radar").then((m) => ({ default: m.Radar })),
);
const Board = lazy(() =>
  import("./radar/Board").then((m) => ({ default: m.Board })),
);
function App({ initial }: { initial: Settings }) {
  const [arrive, fade] = useState(false);
  const [settings, set] = useState(initial);
  const [page, show] = useState(() => moduleAt(location.pathname)),
    [leaving, leave] = useState(-1);
  const [open, toggle] = useState(false),
    [width, resize] = useState(380);
  const [draft, edit] = useState(() => {
    try {
      return localStorage.getItem("offerlai.draft") ?? "";
    } catch {
      return "";
    }
  });
  useLayoutEffect(() => {
    try {
      localStorage.setItem("offerlai.draft", draft);
    } catch {
      /* Storage may be disabled. */
    }
  }, [draft]);
  const {
    thread,
    history,
    switchTo,
    log,
    update,
    store,
    setStatus,
    ready,
    problem,
  } = useHistory();
  const [browsing, browse] = useState(false);
  const [clearing, lock] = useState(false);
  const reviewTarget = useRef<number | null>(null);
  const lastPage = useRef(page);
  const currentThread = useRef(thread);
  useLayoutEffect(() => {
    currentThread.current = thread;
  }, [thread]);
  function startChat(id?: string) {
    if (id !== thread) {
      switchTo(id);
      edit("");
    }
    browse(false);
    requestAnimationFrame(() => input.current?.focus());
  }
  useLayoutEffect(() => {
    if (lastPage.current !== page) {
      lastPage.current = page;
      // Keep an explicitly requested action review visible across navigation.
      const reviewing = reviewTarget.current === page;
      reviewTarget.current = null;
      if (reviewing) return;
      toggle(false);
      switchTo();
      edit("");
      browse(false);
    }
  }, [page]);
  async function clearHistory(id?: string) {
    lock(true);
    await store(undefined, id);
    if (!id || id === currentThread.current) {
      switchTo();
      edit("");
    }
    lock(false);
  }
  const [savingError, saveError] = useState(false);
  const [generating, setGenerating] = useState<string | null>(null);
  const busy = generating !== null;
  const input = useRef<HTMLTextAreaElement>(null),
    end = useRef<HTMLDivElement>(null),
    controller = useRef<AbortController | null>(null);
  const scene = names[page] ?? "主页",
    channel = "chat" as const,
    choice = settings.choices?.[channel] ?? defaults(settings[channel]);
  const queue = useRef(Promise.resolve());
  const context = useRef<unknown>(null);
  const revision = useRef(0);
  useLayoutEffect(() => {
    const receive = (e: Event) => {
      context.current = (e as CustomEvent).detail;
      revision.current++;
    };
    const move = (e: Event) => {
      const page = (e as CustomEvent).detail;
      if (Number.isInteger(page) && page >= -1 && page < modulePaths.length) {
        toggle(false);
        go(page);
      }
    };
    window.addEventListener("seek:context", receive);
    window.addEventListener("seek:go", move);
    return () => {
      window.removeEventListener("seek:context", receive);
      window.removeEventListener("seek:go", move);
      context.current = null;
      revision.current++;
    };
  }, [page]);
  function changeChoice(value: Choice, channel: "chat" | "mock" = "chat") {
    change({
      [channel]: value.engine,
      choices: { ...settings.choices, [channel]: value },
    });
  }
  function change(patch: Partial<Settings>) {
    const next = { ...settings, ...patch };
    set(next);
    queue.current = queue.current
      .then(async () => {
        const r = await fetch("/api/settings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(next),
        });
        saveError(!r.ok);
      })
      .catch(() => saveError(true));
  }
  useEffect(() => {
    if (open && ready) end.current?.scrollIntoView({ block: "nearest" });
  }, [page, ready, open]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.ctrlKey && e.key === "/") {
        e.preventDefault();
        toggle((x) => !x);
      } else if (e.key === "Escape") toggle(false);
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [log, open, browsing]);
  useLayoutEffect(() => {
    function restore() {
      leave(-1);
      fade(false);
      toggle(false);
      show(moduleAt(location.pathname));
    }
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);
  useLayoutEffect(() => {
    document.title = page < 0 ? "Offer来 · 求职工作台" : scene + " · Offer来";
  }, [page, scene]);
  function follow(e: React.MouseEvent<HTMLAnchorElement>, i: number) {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
      return;
    e.preventDefault();
    go(i);
  }
  function go(i: number, dive = false) {
    if (leaving !== -1) return;
    if (moduleAt(location.pathname) !== i)
      window.history.pushState({ workbench: true }, "", moduleUrl(i));
    if (
      !dive ||
      page !== -1 ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      fade(false);
      show(i);
      return;
    }
    leave(i);
  }
  async function send() {
    if (!draft.trim() || busy || clearing || !ready) return;
    const messages: Message[] = [
      ...log.map((m) =>
        m.suggestion && !m.status ? { ...m, status: "建议已失效" } : m,
      ),
      { id: crypto.randomUUID(), role: "user", text: draft.trim() },
    ];
    const abort = new AbortController();
    controller.current = abort;
    edit("");
    setGenerating(thread);
    update(messages);
    let reply = "";
    const initial = revision.current;
    const source = context.current;
    void store(messages.at(-1)!);
    const id = crypto.randomUUID();
    const history = messages
      .filter((m) => !m.interrupted)
      .slice(-16)
      .map(({ role, text, suggestion, status }) => ({
        role,
        text:
          role === "assistant"
            ? [text.split("<action>")[0], suggestion?.summary, status]
                .filter(Boolean)
                .join("\n")
            : text,
      }))
      .filter((m) => m.text);
    try {
      const data = await materials(draft, scene, source);
      await stream(
        {
          messages: history,
          ...choice,
          scene: "全局工作台",
          context: data,
        },
        abort.signal,
        (text) => {
          reply = text;
          update([...messages, { id, role: "assistant", text }]);
        },
      );
      abort.signal.throwIfAborted();
      const result: Message = { id, role: "assistant", text: reply };
      if (reply.includes("<action>")) {
        try {
          result.suggestion = await prepareSuggestion(
            reply,
            page,
            initial,
            data.resume ?? source,
          );
          if (!result.suggestion) result.status = "未收到有效操作，未执行。";
        } catch (e) {
          result.status = (e as Error).message;
        }
      }
      abort.signal.throwIfAborted();
      update([
        ...messages,
        currentThread.current === thread ? result : archive(result),
      ]);
      void store(result);
    } catch (e) {
      const status = abort.signal.aborted ? "已停止生成" : (e as Error).message;
      const failed: Message = {
        id,
        role: "assistant",
        text: reply,
        status,
        interrupted: true,
      };
      update([...messages, failed]);
      void store(failed);
      if (!reply && currentThread.current === thread)
        edit(messages.at(-1)!.text);
    } finally {
      if (controller.current === abort) controller.current = null;
      setGenerating(null);
    }
  }
  return (
    <div
      className={open ? "expanded" : ""}
      onClickCapture={(event) => {
        // Wait for the click so closing the panel cannot move a pointer-down target.
        if (
          open &&
          event.target instanceof Element &&
          !event.target.closest(".copilot")
        )
          toggle(false);
      }}
    >
      {leaving !== -1 && (
        <Dive
          finish={(completed) => {
            fade(completed);
            show(leaving);
            leave(-1);
          }}
        />
      )}
      {arrive && (
        <div
          aria-hidden="true"
          className="arrival"
          onAnimationEnd={() => fade(false)}
        />
      )}
      <header
        inert={!desktop && leaving !== -1}
        onMouseDown={dragHeader}
        className={
          "shell-header flex items-center justify-between" +
          (desktop ? " desktop-frame" : "")
        }
      >
        {desktop && <HistoryButtons />}
        <a
          inert={leaving !== -1}
          href="/"
          className="brand flex items-center gap-2"
          onClick={(e) => follow(e, -1)}
        >
          <Sailboat
            size={33}
            strokeWidth={2.2}
            color="#2563eb"
            aria-hidden="true"
          />
          <b>
            SeekJob <i>Studio</i>
          </b>
        </a>
        <nav aria-label="工作台模块" inert={leaving !== -1}>
          {names.map((n, i) => (
            <a
              href={moduleUrl(i)}
              key={n}
              aria-current={page === i ? "page" : undefined}
              onClick={(e) => follow(e, i)}
            >
              {n}
              {page === i && (
                <i className="module-en" aria-hidden="true">
                  {
                    ["Resume", "Interview", "Launchpad", "Radar", "Dashboard"][
                      i
                    ]
                  }
                </i>
              )}
            </a>
          ))}
        </nav>
        {desktop && <WindowButtons />}
      </header>
      {savingError && <small role="alert">偏好保存失败</small>}
      <div className="layout" inert={leaving !== -1}>
        <main>
          <ModuleBoundary key={page} scene={scene}>
            {page < 0 ? (
              <Sea go={(i) => go(i, true)} leaving={leaving} />
            ) : (
              <Suspense
                fallback={<p className="module-loading">正在打开{scene}…</p>}
              >
                {page === 0 ? (
                  <Resume />
                ) : page === 1 ? (
                  <Mock
                    choice={settings.choices?.mock ?? defaults(settings.mock)}
                    onChoice={(v) => changeChoice(v, "mock")}
                  />
                ) : page === 2 ? (
                  <Apply />
                ) : page === 3 ? (
                  <Radar />
                ) : (
                  <Board />
                )}
              </Suspense>
            )}
          </ModuleBoundary>
          {!open && <AiOrb onOpen={() => toggle(true)} />}
        </main>
        {open && (
          <aside className="copilot" style={{ width }}>
            <div
              className="grip"
              onPointerDown={(e) =>
                e.currentTarget.setPointerCapture(e.pointerId)
              }
              onPointerMove={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId))
                  resize(Math.min(560, Math.max(320, innerWidth - e.clientX)));
              }}
            />
            <div className="flex items-center justify-between">
              <b>AI Copilot</b>
              <button aria-label="收起助手" onClick={() => toggle(false)}>
                <PanelRightClose size={20} />
              </button>
            </div>
            <div className="pilot-tools">
              <div>
                <button
                  aria-label="历史记录"
                  title="历史记录"
                  aria-expanded={browsing}
                  onClick={() => browse(!browsing)}
                >
                  <History size={17} />
                  历史
                </button>
                <button
                  aria-label="新建对话"
                  title="新建对话"
                  onClick={() => startChat()}
                >
                  <Plus size={18} />
                </button>
              </div>
              <ModelPicker
                key={channel}
                scene="全局工作台"
                current={choice}
                busy={busy}
                apply={changeChoice}
              />
            </div>
            {browsing ? (
              <section className="pilot-history" aria-label="历史对话">
                <div>
                  <strong>历史对话</strong>
                  <button
                    disabled={busy || !history.length || clearing}
                    onClick={() => void clearHistory()}
                  >
                    清空全部
                  </button>
                </div>
                {!history.length && <p>暂无历史对话</p>}
                {history.map(([id, items]) => (
                  <div key={id}>
                    <button
                      aria-current={thread === id}
                      disabled={clearing}
                      onClick={() => startChat(id)}
                    >
                      <strong>{items[0].text.slice(0, 80)}</strong>
                      <small>
                        {id === "legacy" ? "早期对话 · " : ""}
                        {items.length} 条消息
                      </small>
                    </button>
                    <button
                      aria-label="删除这条对话"
                      disabled={busy || clearing}
                      onClick={() => void clearHistory(id)}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))}
              </section>
            ) : (
              <>
                <article aria-live="polite">
                  {!log.length && (
                    <div className="pilot-intro">
                      <strong>想在工作台做什么？</strong>
                      {[
                        "打开 Offer 看板",
                        "帮我记录一条投递",
                        "查看本周截止的岗位",
                        "准备一场业务面试",
                      ].map((item) => (
                        <button
                          key={item}
                          disabled={busy || !ready}
                          onClick={() => {
                            edit(item);
                            input.current?.focus();
                          }}
                        >
                          {item} ↗
                        </button>
                      ))}
                    </div>
                  )}
                  {log.map((m, i) =>
                    m.role === "user" ? (
                      <p key={i} className="user">
                        {m.text}
                      </p>
                    ) : (
                      <Advice
                        key={m.id}
                        page={page}
                        current={() => context.current}
                        go={(target) => {
                          reviewTarget.current = target;
                          go(target);
                        }}
                        revision={() => revision.current}
                        enabled={!busy && i === log.length - 1}
                        text={m.text}
                        suggestion={m.suggestion}
                        status={m.status}
                        onStatus={(value) => setStatus(i, value)}
                        onClose={() => toggle(false)}
                      />
                    ),
                  )}
                  {busy && (
                    <small>
                      {generating === thread
                        ? "正在生成…"
                        : "其他对话正在生成，完成后可发送。"}
                    </small>
                  )}

                  <div ref={end} />
                </article>
                <footer>
                  <textarea
                    aria-label="消息"
                    ref={input}
                    value={draft}
                    disabled={busy}
                    onChange={(e) => edit(e.target.value)}
                    onKeyDown={(e) => {
                      if (
                        !e.nativeEvent.isComposing &&
                        e.key === "Enter" &&
                        !e.shiftKey
                      ) {
                        e.preventDefault();
                        send();
                      }
                    }}
                  />
                  <div className="flex justify-between items-center">
                    <small>本机 CLI · 操作需确认</small>
                    <button
                      aria-label={busy ? "停止" : "发送"}
                      disabled={
                        clearing || (!busy && (!draft.trim() || !ready))
                      }
                      onClick={() =>
                        busy ? controller.current?.abort() : send()
                      }
                    >
                      {busy ? <Square /> : <ArrowUp />}
                    </button>
                  </div>
                </footer>
              </>
            )}
            {problem && <small role="alert">{problem}</small>}
          </aside>
        )}
      </div>
    </div>
  );
}
const root = createRoot(document.getElementById("root")!);
fetch("/api/settings")
  .then((r) => r.json())
  .then((p) =>
    root.render(
      <App initial={{ chat: "agy", mock: "agy", reduced: false, ...p }} />,
    ),
  )
  .catch(() =>
    root.render(<p>无法连接本地服务，请重新打开 Offer来 后刷新。</p>),
  );
