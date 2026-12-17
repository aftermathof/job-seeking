import { useEffect, useState, useRef } from "react";
import {
  ArrowLeft,
  Braces,
  Check,
  ChevronDown,
  ClipboardList,
  Download,
  FileText,
  History,
  Image as Photo,
  LoaderCircle,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  RefreshCcw,
  Upload,
  X,
} from "lucide-react";
import { diffWordsWithSpace } from "diff";
import { ResumeChat } from "./ResumeChat";
import { FileTree } from "./FileTree";
import { Editor, type EditorHandle, type Span } from "./Editor";
import { Page, loadPDF, extract, firstImage, type Pdf } from "./Document";
import {
  api,
  request,
  message,
  Saver,
  loadDraft,
  type Initial,
  type Compile,
  type Versions,
  type Draft,
} from "./draft";
import { template, textToTex } from "../../../resume-template";
import "./resume.css";

type Panel = "change" | null;
type Patch = Span & {
  before: string;
  after: string;
  base: string;
  ledger?: string;
  files?: Draft["files"];
  notes?: string;
};
type Result = Compile & { pdf?: Pdf; source: string; files: Draft["files"] };
// Keep one parsed document across module switches. The server validates its ID on entry.
let lastPreview: { id: string; pdf: Pdf } | undefined;
function download(href: string, name: string) {
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  a.click();
}
export function Resume() {
  const [start, init] = useState<Initial | null>(null),
    [error, warn] = useState("");
  const [tick, retry] = useState(0);
  useEffect(() => {
    let live = true;
    loadDraft()
      .then((data) => {
        if (live) init(data);
      })
      .catch((e) => {
        if (live) warn(message(e));
      });
    return () => {
      live = false;
    };
  }, [tick]);
  if (!start)
    return (
      <div className="rs-root rs-loading">
        {error || "正在读取简历…"}
        {error && (
          <button
            onClick={() => {
              warn("");
              retry(tick + 1);
            }}
          >
            重试
          </button>
        )}
      </div>
    );
  return <Studio data={start} />;
}
function VersionsDialog({
  history,
  close,
}: {
  history: Versions;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [preview, view] = useState("");
  const trigger = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  function back() {
    view("");
    requestAnimationFrame(() =>
      trigger.current?.focus({ preventScroll: true }),
    );
  }
  return (
    <dialog
      ref={ref}
      className="rs-versions"
      aria-label="定稿版本"
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) {
          if (preview) back();
          else close();
        }
      }}
      onCancel={close}
    >
      <div className="rs-root" style={{ display: preview ? "none" : "flex" }}>
        <header>
          <h2>定稿版本</h2>
          <button aria-label="关闭定稿版本" onClick={close}>
            <X />
          </button>
        </header>
        <div className="rs-version-list">
          {!history.versions.length && (
            <p>还没有定稿。确认定稿后，可以在这里查看每个版本的 PDF。</p>
          )}
          {history.versions.map((v) => (
            <article key={v.id}>
              <h3>
                简历定稿 {v.id}
                {v.id === history.latest_confirmed_version_id && (
                  <small>最新定稿</small>
                )}
              </h3>
              <time dateTime={v.createdAt}>
                {new Date(v.createdAt).toLocaleString("zh-CN", {
                  hour12: false,
                })}
              </time>
              <button
                className="rs-primary"
                aria-label={"查看 PDF " + v.id}
                onClick={(e) => {
                  trigger.current = e.currentTarget;
                  view(v.id);
                }}
              >
                <FileText />
                查看 PDF
              </button>
            </article>
          ))}
        </div>
      </div>
      {preview && <SnapshotPdf id={preview} back={back} close={close} />}
    </dialog>
  );
}
function SnapshotPdf({
  id,
  back,
  close,
}: {
  id: string;
  back: () => void;
  close: () => void;
}) {
  const [pdf, setPdf] = useState<Pdf>();
  const [error, setError] = useState("");
  const [zoom, scale] = useState(100);
  useEffect(() => {
    let live = true;
    let doc: Pdf | undefined;
    loadPDF(api + "/pdf/" + encodeURIComponent(id))
      .then((loaded) => {
        if (!live) return void loaded.loadingTask.destroy();
        doc = loaded;
        setPdf(loaded);
      })
      .catch(() => {
        if (live) setError("无法读取这份定稿，请返回定稿列表检查版本。");
      });
    return () => {
      live = false;
      if (doc) void doc.loadingTask.destroy();
    };
  }, [id]);
  return (
    <section className="rs-root" aria-label="定稿 PDF 预览">
      <div className="rs-top">
        <div className="rs-name">
          <button autoFocus onClick={back} title="返回定稿列表 (Esc)">
            <ArrowLeft /> 返回简历工坊
          </button>
          <strong>定稿 {id}</strong>
        </div>
        <div className="rs-btns">
          <button
            disabled={zoom <= 60}
            aria-label="缩小"
            onClick={() => scale(zoom - 10)}
          >
            <Minus />
          </button>
          <button onClick={() => scale(100)}>{zoom}%</button>
          <button
            disabled={zoom >= 250}
            aria-label="放大"
            onClick={() => scale(zoom + 10)}
          >
            <Plus />
          </button>
          <button className="rs-primary" onClick={close}>
            <X /> 关闭
          </button>
        </div>
      </div>
      <div className="rs-pages">
        {pdf ? (
          <div style={{ width: "min(100%, 900px)", margin: "auto" }}>
            {Array.from({ length: pdf.numPages }, (_, i) => (
              <Page key={i} pdf={pdf} no={i + 1} zoom={zoom} />
            ))}
          </div>
        ) : (
          <p role="status">{error || "正在读取定稿…"}</p>
        )}
      </div>
    </section>
  );
}
function Studio({ data }: { data: Initial }) {
  const lookup = useRef(0);
  const [files, setFiles] = useState(data.files);
  const [source, setSource] = useState(data.source || template);
  const [ledger, setLedger] = useState(data.ledger);
  const jd = data.jd;
  const [status, setStatus] = useState(
    data.source ? "本地草稿" : "示例 · 尚未保存",
  );
  const [selection, select] = useState<Span>({ from: 0, to: 0 });
  const [history, setHistory] = useState<Versions>(data);
  const [result, setResult] = useState<Result | null>(null);
  const [reading, readWide] = useState(false);
  const [splitZoom, setSplitZoom] = useState(100);
  const [wideZoom, setWideZoom] = useState(100);
  const zoom = reading ? wideZoom : splitZoom;
  const scale = reading ? setWideZoom : setSplitZoom;
  const [panel, panelTo] = useState<Panel>(null);
  const [busy, wait] = useState("");
  const [patch, compare] = useState<Patch | null>(null);
  const [notice, hint] = useState(""),
    [error, warn] = useState("");
  const [retryId, retry] = useState(0);
  const forceNext = useRef(false);
  const savedPreview =
    !retryId && source === (data.source || template) && files === data.files
      ? data.preview
      : null;
  const [versionsOpen, showVersions] = useState(false);
  const [saver] = useState(() => new Saver(data.revision));
  const saveTimer = useRef(0);
  const unsaved = useRef<Draft | null>(null);
  const editor = useRef<EditorHandle>(null),
    upload = useRef<HTMLInputElement>(null);

  const current =
    result?.source === source && result.files === files ? result : null;
  const active = current?.pdf;
  useEffect(() => {
    lookup.current++;
  }, [current]);
  async function locate(page: number, x: number, y: number, text: string) {
    if (!current?.pdf || busy) return warn("请等待当前源码编译完成后再定位。");
    const token = ++lookup.current;
    const { line } = await request<{ line: number | null }>("/locate", {
      id: current.id,
      page,
      x,
      y,
    }).catch(() => ({ line: null }));
    if (token !== lookup.current) return;
    const rows = source.split("\n");
    const normalize = (v: string) =>
      v.normalize("NFKC").replace(/[^\p{L}\p{N}]/gu, "");
    const key = normalize(text);
    const hits =
      key.length >= 2
        ? rows.flatMap((row, i) =>
            normalize(row.replace(/\\[a-zA-Z]+\*?/g, "")).includes(key)
              ? [i + 1]
              : [],
          )
        : [];
    // A macro can point SyncTeX at the closing brace rather than the argument.
    const target =
      hits.length === 1
        ? hits[0]
        : line && hits.length
          ? hits.reduce((a, b) =>
              Math.abs(a - line) <= Math.abs(b - line) ? a : b,
            )
          : line;
    if (!target || target > rows.length)
      return warn("未能定位这段文字，请点击同一行的其他文字。");
    clear();
    readWide(false);
    requestAnimationFrame(() => editor.current?.jump(target));
  }
  const pdf = result?.pdf;
  const ready = !!active && !busy && source !== template;
  const selected = source.slice(selection.from, selection.to);
  const headings = source
    .split("\n")
    .map((line, i) => ({
      line: i + 1,
      title: /^\s*\\(?:heading|(?:sub)*section|chapter)\*?\{([^}]+)\}/.exec(
        line,
      )?.[1],
    }))
    .filter((h) => h.title);
  const clear = () => {
    hint("");
    warn("");
  };
  const latest = history.latest_confirmed_version_id;
  function save(next: Draft) {
    if (next.source === template) next = { ...next, source: "" };
    unsaved.current = next;
    setStatus("保存中…");
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      saver
        .save(next)
        .then(() => {
          if (unsaved.current === next) {
            unsaved.current = null;
            setStatus("已保存");
          }
        })
        .catch((e) => {
          warn(message(e));
          setStatus("未保存");
        });
    }, 360);
  }
  function update(value: string) {
    setSource(value);
    save({ source: value, ledger, jd, files });
  }
  useEffect(() => {
    const preventLostEdits = (e: BeforeUnloadEvent) => {
      if (!unsaved.current) return;
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", preventLostEdits);
    return () => {
      window.removeEventListener("beforeunload", preventLostEdits);
      window.clearTimeout(saveTimer.current);

      if (unsaved.current) void saver.save(unsaved.current).catch(() => {});
    };
  }, []);
  useEffect(() => {
    let live = true,
      timer = 0;
    let force = forceNext.current;
    forceNext.current = false;
    async function display(build: Compile) {
      const pdf =
        !force && lastPreview?.id === build.id
          ? lastPreview.pdf
          : await loadPDF(api + "/pdf/" + build.id);
      if (!live) {
        if (pdf !== lastPreview?.pdf) void pdf.loadingTask.destroy();
        return;
      }
      const previous = lastPreview;
      lastPreview = { id: build.id, pdf };
      setResult({ ...build, pdf, source, files });
      if (previous && previous.pdf !== pdf)
        void previous.pdf.loadingTask.destroy();
    }
    const run = async () => {
      try {
        if (savedPreview && !force) {
          try {
            await display(savedPreview);
            return;
          } catch {
            if (!live) return;
            force = true;
          }
        }
        const reply = await fetch(api + "/compile", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ source, files, force }),
        });
        if (!live) return;
        if (reply.status === 429) {
          timer = window.setTimeout(run, 650);
          return;
        }
        const build: Compile = await reply.json();
        if (!reply.ok || build.error)
          throw Object.assign(Error(build.error || "编译未成功。"), {
            line: build.line,
          });
        await display(build);
      } catch (e) {
        if (live)
          setResult({
            source,
            files,
            id: "",
            warnings: [],
            error: message(e),
            line: (e as { line?: number }).line,
          });
      }
    };
    if (savedPreview || force) void run();
    else timer = window.setTimeout(run, 500);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [source, files, retryId, savedPreview]);
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent("seek:context", {
        detail: {
          selection: selected.slice(0, 6000),
          resume_version: latest,
          ready,

          source: source.slice(0, 14000),
        },
      }),
    );
  }, [source, selected, latest, ready]);
  useEffect(() => {
    function action(event: Event) {
      const { action, payload } = (event as CustomEvent).detail;
      if (action === "resume.confirm_latest") {
        void confirm();
        return;
      }
      if (action !== "resume.patch") return;
      const { before, after } = payload ?? {};
      if (
        typeof before !== "string" ||
        !before ||
        typeof after !== "string" ||
        !source.includes(before)
      )
        return warn("未找到原文，请重新选择段落。");
      if (
        source.indexOf(before) !== source.lastIndexOf(before) &&
        selected !== before
      )
        return warn("原文出现多次，请选中要修改的段落。");
      const from =
        selected === before ? selection.from : source.indexOf(before);
      show({ base: source, before, after, from, to: from + before.length });
    }
    window.addEventListener("seek:action", action);
    return () => window.removeEventListener("seek:action", action);
  });
  function show(proposal: Patch) {
    readWide(false);
    compare(proposal);
    panelTo("change");
  }
  function apply() {
    if (!patch || patch.base !== source)
      return warn("原文已变化，请重新生成建议。");
    clear();
    editor.current?.replace(patch, patch.after);
    if (patch.ledger !== undefined) {
      setLedger(patch.ledger);
      if (patch.files) setFiles(patch.files);
      save({
        source:
          source.slice(0, patch.from) + patch.after + source.slice(patch.to),
        ledger: patch.ledger,
        files: patch.files ?? files,
        jd,
      });
    }
    compare(null);
    panelTo(null);
    hint("已写入草稿，可按 Ctrl+Z 撤销源码。");
  }
  async function importFile(file: File) {
    clear();
    wait("正在导入");
    try {
      const isPdf = /\.pdf$/i.test(file.name);
      if (file.size > (isPdf ? 18 * 1024 * 1024 : 600000))
        throw Error("文件过大，请选择较小的简历。");
      let next = "";
      if (isPdf) {
        const doc = await loadPDF(new Uint8Array(await file.arrayBuffer()));
        try {
          if (doc.numPages > 24) throw Error("仅支持 24 页以内的简历。");
          const plain = await extract(doc);
          if (!plain.trim())
            throw Error("扫描件未包含可提取文字，请先 OCR 或导入 .tex。");
          next = textToTex(plain);
        } finally {
          await doc.loadingTask.destroy();
        }
      } else if (/\.tex$/i.test(file.name))
        next = new TextDecoder("utf-8", { fatal: true })
          .decode(await file.arrayBuffer())
          .replace(/\r\n?/g, "\n");
      else throw Error("请选择 UTF-8 编码的 .tex 或 PDF 文件。");
      if (!next.trim() || next.length > 200000)
        throw Error("源码为空或超出 20 万字。");
      show({
        base: source,
        before: source,
        after: next,
        from: 0,
        to: source.length,
        ledger: "",
        notes: isPdf
          ? "已提取 PDF 文字并重新排版。请核对换行、顺序和特殊字符。采纳后会替换草稿。"
          : "采纳后将编译新源码并替换草稿，请只导入可信文件。历史定稿仍可查看。",
      });
    } catch (e) {
      warn(message(e));
    } finally {
      wait("");
    }
  }
  async function confirm() {
    if (!active || !ready) return warn("请先完成简历编辑并等待编译成功。");
    clear();
    wait("正在定稿");
    try {
      clearTimeout(saveTimer.current);
      const revision = await saver.save({ source, ledger, jd, files });
      unsaved.current = null;
      setStatus("已保存");
      const [text, png] = await Promise.all([
        extract(active),
        firstImage(active),
      ]);
      const info = await request<Versions>("/confirm", {
        buildId: current!.id,
        revision,
        text,
        png,
      });
      setHistory(info);
      hint(
        info.latest_confirmed_version_id + " 已定稿。模拟面试将使用这份简历。",
      );
    } catch (e) {
      warn(message(e));
    } finally {
      wait("");
    }
  }
  return (
    <div className="rs-root">
      {versionsOpen && (
        <VersionsDialog history={history} close={() => showVersions(false)} />
      )}
      <div className="rs-top">
        <div className="rs-name">
          <FileText size={22} />
          <strong>
            简历工坊<i className="module-title-en">Resume</i>
          </strong>
        </div>
        <div className="rs-btns">
          <input
            type="file"
            ref={upload}
            hidden
            accept=".tex,.pdf"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void importFile(file);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={(e) => {
              const chat = e.currentTarget
                .closest(".rs-root")
                ?.querySelector(".rc-chat");
              chat
                ?.querySelector<HTMLButtonElement>(
                  '.rc-heading [aria-expanded="false"]',
                )
                ?.click();
              requestAnimationFrame(() => {
                const input = chat?.querySelector("textarea");
                chat?.scrollIntoView({ block: "end" });
                input?.focus({ preventScroll: true });
              });
            }}
          >
            简历对话 ↓
          </button>
          <button disabled={!!busy} onClick={() => upload.current?.click()}>
            <Upload />
            导入简历
          </button>
          <button aria-haspopup="dialog" onClick={() => showVersions(true)}>
            <History />
            定稿版本
          </button>
        </div>
      </div>
      {(notice || error || busy) && (
        <div role="status" className={"rs-note" + (error ? " rs-error" : "")}>
          {busy && <LoaderCircle className="animate-spin" />}
          {busy || error || notice}
          <div className="rs-btns">
            {!busy && (
              <button onClick={clear} aria-label="关闭提示">
                <X />
              </button>
            )}
          </div>
        </div>
      )}
      <div className={reading ? "rs-split rs-reading" : "rs-split"}>
        <FileTree
          disabled={!!busy}
          files={files}
          source={source}
          onImport={importFile}
          onMain={() => {
            panelTo(null);
            editor.current?.focus();
          }}
          onFiles={(next) => {
            setFiles(next);
            save({ source, ledger, jd, files: next });
          }}
          onInsert={(name) => {
            editor.current?.replace(
              { from: selection.from, to: selection.from },
              "\\includegraphics[width=3cm]{" + name + "}",
            );
            hint("已插入图片，请确保导言区加载 graphicx。");
          }}
        />
        <div className="rs-left">
          <div className="rs-tools">
            <label>
              <Braces />
              <select
                aria-label="章节大纲"
                value=""
                onChange={(e) => editor.current?.jump(Number(e.target.value))}
              >
                <option value="">源码大纲</option>
                <option value="1">文档开头</option>
                {headings.map((h) => (
                  <option value={h.line} key={h.line}>
                    {h.title}
                  </option>
                ))}
              </select>
              <ChevronDown />
            </label>
          </div>
          <div className="rs-editor" inert={!!busy}>
            <Editor
              ref={editor}
              value={source}
              change={update}
              select={select}
            />
          </div>
          {panel && (
            <div className="rs-panel">
              <div className="rs-panel-title">
                <strong>核对修改</strong>
                <button aria-label="收起工具" onClick={() => panelTo(null)}>
                  <X />
                </button>
              </div>
              {panel === "change" && patch && (
                <>
                  <p>{patch.notes}</p>
                  <pre className="rs-diff">
                    {diffWordsWithSpace(patch.before, patch.after, {
                      timeout: 45,
                    })?.map((p, i) =>
                      p.added ? (
                        <ins key={i}>{p.value}</ins>
                      ) : p.removed ? (
                        <del key={i}>{p.value}</del>
                      ) : (
                        p.value
                      ),
                    ) ?? patch.after}
                  </pre>
                  <div className="rs-btns">
                    <button onClick={() => panelTo(null)}>取消</button>
                    <button
                      disabled={!!busy}
                      className="rs-primary"
                      onClick={apply}
                    >
                      <Check />
                      采纳修改
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
          <div className="rs-status">
            <span>{status}</span>
            <span>Ctrl + 点击 PDF 文字定位源码</span>
            <span>
              {selected
                ? "已选 " + selected.length + " 字符"
                : source.split("\n").length + " 行"}
            </span>
          </div>
        </div>
        <div className="rs-right">
          <div className="rs-tools">
            <span className="rs-check">
              {!current ? (
                <>
                  <LoaderCircle className="animate-spin" />
                  {savedPreview ? "读取预览…" : "编译中"}
                </>
              ) : current.error ? (
                "编译失败"
              ) : (
                <>
                  <Check />
                  已编译 · {pdf?.numPages} 页
                </>
              )}
            </span>
            <div className="rs-btns">
              <button
                aria-pressed={reading}
                title={reading ? "返回双栏" : "放大阅读"}
                onClick={() => {
                  readWide(!reading);
                }}
              >
                {reading ? <Minimize2 /> : <Maximize2 />}
                {reading ? "返回双栏" : "放大阅读"}
              </button>
              <button
                aria-label="缩小"
                disabled={zoom <= 60}
                onClick={() => scale(zoom - 10)}
              >
                <Minus />
              </button>
              <button title="适合栏宽" onClick={() => scale(100)}>
                {zoom}%
              </button>
              <button
                aria-label="放大"
                disabled={zoom >= 300}
                onClick={() => scale(zoom + 10)}
              >
                <Plus />
              </button>
              <button
                aria-label="重新编译"
                onClick={() => {
                  forceNext.current = true;
                  setResult(null);
                  retry(retryId + 1);
                }}
              >
                <RefreshCcw />
              </button>
            </div>
          </div>
          {current?.error && (
            <div role="alert" className="rs-note rs-error">
              {current.error}
              {current.line && (
                <button
                  onClick={() => {
                    readWide(false);
                    requestAnimationFrame(() =>
                      editor.current?.jump(current.line!),
                    );
                  }}
                >
                  定位到第 {current.line} 行
                </button>
              )}
            </div>
          )}
          {current &&
            (current.warnings.length > 0 || (pdf?.numPages ?? 0) > 1) && (
              <div className="rs-note rs-error">
                {current.warnings.join(" · ") ||
                  "超过一页，建议检查排版。PNG 仅包含首页。"}
              </div>
            )}
          <div
            className="rs-pages"
            aria-label="PDF 预览"
            title="拖选复制文字 · Ctrl + 点击定位源码"
          >
            {pdf &&
              Array.from({ length: pdf.numPages }, (_, i) => (
                <Page
                  locate={locate}
                  pdf={pdf}
                  key={i}
                  no={i + 1}
                  zoom={zoom}
                  change={
                    panel === "change" &&
                    patch?.base === source &&
                    patch.ledger === undefined &&
                    active
                      ? patch
                      : undefined
                  }
                />
              ))}
          </div>
        </div>
      </div>
      <div className="rs-bottom">
        <span>
          <ClipboardList />
          {latest ? "模拟面试已绑定 " + latest : "定稿后可用于模拟面试和投递"}
        </span>
        <div className="rs-btns">
          <button
            onClick={() => {
              const url = URL.createObjectURL(
                new Blob([source], { type: "text/plain;charset=utf-8" }),
              );
              download(url, "main.tex");
              setTimeout(() => URL.revokeObjectURL(url), 8000);
            }}
          >
            导出 .tex
          </button>
          <button
            disabled={!active || !!busy}
            onClick={() =>
              active &&
              firstImage(active)
                .then((png) => download(png, "resume.png"))
                .catch((e) => warn(message(e)))
            }
          >
            <Photo />
            首页 PNG
          </button>
          <button
            disabled={!active}
            onClick={() =>
              current && download(api + "/pdf/" + current.id, "resume.pdf")
            }
          >
            <Download />
            导出 PDF
          </button>
          <button className="rs-primary" disabled={!ready} onClick={confirm}>
            <Check />
            确认定稿
          </button>
        </div>
      </div>
      <div inert={!!busy} className="rs-chat-host">
        <ResumeChat
          source={source}
          selected={selected}
          onReplace={(range, text) => {
            readWide(false);
            clear();
            panelTo(null);
            editor.current?.replace(range, text);
            hint("已更新草稿，可按 Ctrl+Z 撤销。");
          }}
        />
      </div>
    </div>
  );
}
