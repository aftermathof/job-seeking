import { useRef, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  FileText,
  Image,
  Plus,
  X,
  ArrowDownAZ,
  ArrowUpZA,
  PanelLeftOpen,
  Trash2,
  Download,
  Replace,
  FilePlus2,
} from "lucide-react";
import { api, message, request, type ProjectImage } from "./draft";
type Props = {
  source: string;
  files: ProjectImage[];
  onFiles: (images: ProjectImage[]) => void;
  onImport: (file: File) => void;
  onMain: () => void;
  onInsert: (name: string) => void;
  disabled: boolean;
};
export function FileTree({
  source,
  files,
  onFiles,
  onImport,
  onMain,
  onInsert,
  disabled,
}: Props) {
  const [open, setOpen] = useState(false),
    [expanded, expand] = useState(true),
    [descending, sort] = useState(false),
    [chosen, choose] = useState(""),
    [removing, remove] = useState(false),
    [loading, lock] = useState(false),
    [error, warn] = useState("");
  const latest = useRef({ files, onFiles });
  latest.current = { files, onFiles };
  const picker = useRef<HTMLInputElement>(null),
    target = useRef("");
  const image = files.find((f) => f.name === chosen);
  const refs = Array.from(
    new Set(
      [
        ...source
          .replace(/%[^\n]*/g, "")
          .matchAll(
            /\\includegraphics\s*(?:\[[^\]]*\])?\s*\{([^{}\\/]+\.(?:jpe?g|png))\}/gi,
          ),
      ].map((m) => m[1]),
    ),
  ).filter((name) => !files.some((f) => f.name === name));
  function select(name: string) {
    choose(name);
    remove(false);
    warn("");
  }
  function browse(name = "") {
    target.current = name;
    const el = picker.current!;
    el.accept = name ? ".jpg,.jpeg,.png" : ".jpg,.jpeg,.png,.tex,.pdf";
    el.click();
  }
  async function upload(file: File, name: string) {
    warn("");
    if (!name && /\.(tex|pdf)$/i.test(file.name)) {
      select("");
      onImport(file);
      return;
    }
    name = name || file.name;
    if (
      !target.current &&
      files.some((f) => f.name.toLowerCase() === name.toLowerCase())
    ) {
      select(
        files.find((f) => f.name.toLowerCase() === name.toLowerCase())!.name,
      );
      warn("同名图片已存在，请点「替换」。");
      return;
    }
    if (file.size > 8388608) return warn("图片不能超过 8 MB。");
    if (!target.current && files.length >= 16)
      return warn("项目最多支持 16 张图片。");
    lock(true);
    try {
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(",")[1]);
        reader.onerror = () => reject(Error("图片读取失败"));
        reader.readAsDataURL(file);
      });
      const item = await request<ProjectImage>("/images", { data, name });
      if (latest.current.files !== files)
        throw Error("项目文件已变化，请重新添加。");
      latest.current.onFiles([...files.filter((f) => f.name !== name), item]);
      select(name);
      expand(true);
    } catch (e) {
      warn(message(e));
    } finally {
      lock(false);
    }
  }
  if (!open)
    return (
      <div className="rs-tree rs-tree-tab">
        <button
          title="打开文件树"
          aria-label="打开文件树"
          onClick={() => setOpen(true)}
        >
          <PanelLeftOpen />
        </button>
      </div>
    );
  return (
    <div className="rs-tree" aria-label="文件树" role="region">
      <input
        ref={picker}
        type="file"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void upload(file, target.current);
        }}
      />
      <div className="rs-tree-head">
        <button aria-expanded={expanded} onClick={() => expand(!expanded)}>
          {expanded ? <ChevronDown /> : <ChevronRight />}文件树
        </button>
        <button
          title="添加图片或导入可信简历"
          aria-label="添加文件"
          disabled={disabled || loading}
          onClick={() => browse()}
        >
          <Plus />
        </button>
        <button
          title="按名称排序"
          aria-label="按名称排序"
          aria-pressed={descending}
          onClick={() => sort(!descending)}
        >
          {descending ? <ArrowUpZA /> : <ArrowDownAZ />}
        </button>
        <button
          title="收起文件树"
          aria-label="收起文件树"
          onClick={() => setOpen(false)}
        >
          <X />
        </button>
      </div>
      {expanded && (
        <div className="rs-filelist">
          <button
            aria-pressed={!image}
            onClick={() => {
              select("");
              onMain();
            }}
          >
            <FileText />
            main.tex
          </button>
          {[...files]
            .sort(
              (a, b) => (descending ? -1 : 1) * a.name.localeCompare(b.name),
            )
            .map((f) => (
              <button
                key={f.name}
                aria-pressed={image === f}
                onClick={() => select(f.name)}
              >
                <Image />
                <span>{f.name}</span>
              </button>
            ))}
          {refs.map((n) => (
            <button
              key={n}
              className="rs-missing"
              disabled={disabled || loading}
              title={"上传图片并命名为 " + n}
              onClick={() => browse(n)}
            >
              <FilePlus2 />
              <span>
                {n}
                <small>点击补充图片</small>
              </span>
            </button>
          ))}
        </div>
      )}
      {image && expanded && (
        <div className="rs-fileinfo">
          <img alt={image.name} src={api + "/images/" + image.id} />
          <div>
            <a
              download={image.name}
              title="下载图片"
              aria-label="下载图片"
              href={api + "/images/" + image.id}
            >
              <Download />
            </a>
            <button
              disabled={disabled || loading}
              onClick={() => browse(image.name)}
            >
              <Replace />
              替换
            </button>
            <button
              aria-label="移除图片"
              title="移除图片"
              onClick={() => remove(!removing)}
            >
              <Trash2 />
            </button>
          </div>
          {!source.includes("{" + image.name + "}") && (
            <button disabled={disabled} onClick={() => onInsert(image.name)}>
              插入到光标处
            </button>
          )}
          {removing && (
            <>
              <p>从草稿移除？定稿保留原图。</p>
              <div>
                <button onClick={() => remove(false)}>取消</button>
                <button
                  disabled={disabled || loading}
                  onClick={() => {
                    onFiles(files.filter((f) => f !== image));
                    select("");
                  }}
                >
                  确认移除
                </button>
              </div>
            </>
          )}
        </div>
      )}
      {(error || loading) && <p role="status">{error || "正在添加图片…"}</p>}
    </div>
  );
}
