import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import {
  existsSync,
  readFileSync,
  writeFileSync,
  mkdtempSync,
  mkdirSync,
  rmSync,
  readdirSync,
  statSync,
  renameSync,
  unlinkSync,
} from "node:fs";
import path from "node:path";
const run = promisify(execFile);
const root = path.resolve(import.meta.dirname, "../../../../workspace");
export const dir =
  process.env.NODE_ENV === "test" && process.env.SEEK_RESUME_TEST_DIR
    ? path.resolve(process.env.SEEK_RESUME_TEST_DIR)
    : path.join(root, "resume");
const builds = path.join(dir, "builds");
const tools = path.join(root, "tools");
const tex = path.join(tools, "texlive");
const bin = path.join(tex, "bin", "windows");
const local = path.join(bin, "xelatex.exe");
export const engine = existsSync(local) ? local : "xelatex";
mkdirSync(builds, { recursive: true });
export function hash(source: string) {
  return createHash("sha256").update(source).digest("hex");
}
export function buildId(source: string, assets = new Map<string, Buffer>()) {
  const files = [...assets.keys()]
    .sort()
    .map((name) => [
      name,
      createHash("sha256").update(assets.get(name)!).digest("hex"),
    ]);
  return hash(JSON.stringify(["synctex-v1", engine, source, files]));
}
export async function typeset(folder: string) {
  const env: NodeJS.ProcessEnv = {
    PATH:
      engine === local
        ? bin + path.delimiter + (process.env.PATH ?? "")
        : process.env.PATH,
    SystemRoot: process.env.SystemRoot,
    WINDIR: process.env.WINDIR,
    USERPROFILE: process.env.USERPROFILE,
    LOCALAPPDATA: process.env.LOCALAPPDATA,
    HOME: process.env.HOME,
    TMP: folder,
    TEMP: folder,
    openout_any: "p",
    openin_any: "p",
    shell_escape: "f",
    MKTEXTFM: "0",
    MKTEXFMT: "0",
    MKTEXMF: "0",
    MKTEXPK: "0",
    max_print_line: "1000",
  };
  if (engine === local)
    env.FONTCONFIG_FILE = path
      .join(tex, "texmf-var/fonts/conf/fonts.conf")
      .replaceAll("\\", "/");
  const pass = () =>
    run(
      engine,
      [
        "-synctex=1",
        "-no-shell-escape",
        "-no-parse-first-line",
        "-interaction=nonstopmode",
        "-halt-on-error",
        "-file-line-error",
        "main.tex",
      ],
      {
        cwd: folder,
        env,
        windowsHide: true,
        timeout: 45000,
        maxBuffer: 4 * 1024 * 1024,
        encoding: "utf8",
      },
    );
  const result = await pass();
  return /Rerun to get (?:cross-references|outlines) right/i.test(result.stdout)
    ? pass()
    : result;
}
export const buildFile = (id: string) => path.join(builds, id + ".pdf");
// SyncTeX uses PDF points from the top left. Only return a main.tex line,
// never expose local source paths or launch an external editor.
export async function sourceLine(
  id: string,
  page: number,
  x: number,
  y: number,
) {
  if (!existsSync(path.join(builds, id + ".synctex.gz"))) return null;
  const exe = path.join(bin, "synctex.exe");
  try {
    const { stdout } = await run(
      existsSync(exe) ? exe : "synctex",
      [
        "edit",
        "-o",
        page + ":" + x.toFixed(3) + ":" + y.toFixed(3) + ":" + id + ".pdf",
      ],
      {
        cwd: builds,
        timeout: 4000,
        windowsHide: true,
        maxBuffer: 65536,
        env: {
          PATH: process.env.PATH,
          SystemRoot: process.env.SystemRoot,
          WINDIR: process.env.WINDIR,
        },
      },
    );
    const match = /^Input:(?:.*[\\/])?main\.tex\r?\nLine:(\d+)/im.exec(stdout);
    return match ? Number(match[1]) : null;
  } catch {
    return null;
  }
}
type Job = { id: string; warnings: string[]; error?: string; line?: number };
function warnings(log: string) {
  return [
    ...new Set(
      log.match(/(?:Overfull [^\r\n]+|Missing character:[^\r\n]+)/g) ?? [],
    ),
  ]
    .slice(0, 4)
    .map((s) => s.slice(0, 250));
}
function prune() {
  const pdfs = readdirSync(builds)
    .filter((n) => /^[a-f0-9]{64}\.pdf$/.test(n))
    .map((n) => path.join(builds, n));
  for (const old of pdfs
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)
    .slice(8)) {
    try {
      unlinkSync(old);
      rmSync(old.slice(0, -4) + ".synctex.gz", { force: true });
      if (existsSync(old + ".json")) unlinkSync(old + ".json");
    } catch {
      /* An active download may hold a file lock. */
    }
  }
}
export function cachedBuild(id: string): Job | null {
  const file = buildFile(id);
  try {
    if (!statSync(file).size || !statSync(path.join(builds, id + ".synctex.gz")).size) return null;
    const info = JSON.parse(readFileSync(file + ".json", "utf8"));
    return info.id === id && !info.error && Array.isArray(info.warnings) ? info : null;
  } catch {
    return null;
  }
}
async function compile(
  source: string,
  id: string,
  assets: Map<string, Buffer>,
): Promise<Job> {
  const file = buildFile(id);
  const folder = mkdtempSync(path.join(builds, "tmp-"));
  try {
    writeFileSync(path.join(folder, "main.tex"), source);
    for (const [name, data] of assets) {
      if (
        !/^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,84}\.(?:jpg|jpeg|png)$/iu.test(
          name,
        ) ||
        /^(con|prn|aux|nul|com\d|lpt\d)[. ]/i.test(name)
      )
        return {
          id,
          error: "请检查图片名，只使用当前目录中的 PNG 或 JPEG 文件。",
          warnings: [],
        };
      writeFileSync(path.join(folder, name), data, { flag: "wx" });
    }
    await typeset(folder);
    const pdf = path.join(folder, "main.pdf");
    if (!existsSync(pdf))
      return { id, error: "没有可输出的页面，请检查正文。", warnings: [] };
    const info = {
      id,
      warnings: warnings(readFileSync(path.join(folder, "main.log"), "utf8")),
    };
    const map = path.join(folder, "main.synctex.gz");
    if (existsSync(map)) renameSync(map, path.join(builds, id + ".synctex.gz"));
    renameSync(pdf, file);
    writeFileSync(file + ".json", JSON.stringify(info));
    prune();
    return info;
  } catch (e) {
    const err = e as {
      stdout?: string;
      stderr?: string;
      code?: string;
      killed?: boolean;
    };
    const log = (err.stdout ?? "") + "\n" + (err.stderr ?? "");
    const direct = /main\.tex:(\d+):\s*([^\r\n]+)/i.exec(log);
    const missing = /File ['\x60]([^'\r\n]+)' not found/i.exec(log);
    // LaTeX can report the next command as the line for a missing package.
    const font = /The font "([^"\r\n]+)" cannot be found/i.exec(log);
    const search = missing?.[1].replace(/\.(sty|cls)$/i, "") ?? font?.[1];
    const declared = search
      ? source
          .split("\n")
          .findIndex(
            (line) =>
              !line.trimStart().startsWith("%") && line.includes(search),
          )
      : -1;
    const detail = missing
      ? (/\.(?:jpeg|jpg|png)$/i.test(missing[1])
          ? "请上传图片 "
          : "缺少 TeX 文件 ") + missing[1]
      : font
        ? "字体未安装：" + font[1]
        : (direct?.[2] ??
          log
            .split(/\r?\n/)
            .find((s) => /^(?:!|.*?fatal:|.*?error:|.*?:\d+: )/i.test(s)));
    return {
      id,
      warnings: [],
      line:
        declared >= 0 ? declared + 1 : direct ? Number(direct[1]) : undefined,
      error:
        err.code === "ENOENT"
          ? "未找到 XeLaTeX，请检查 workspace/tools/texlive 或系统 PATH。"
          : err.killed
            ? "编译超时，请检查循环、字体与宏包。"
            : (detail?.slice(0, 420) ??
              "编译失败，请检查本机 TeX 宏包与字体。"),
    };
  } finally {
    rmSync(folder, { recursive: true, force: true, maxRetries: 2 });
  }
}
const jobs = new Map<string, Promise<Job>>();
export function build(source: string, assets = new Map<string, Buffer>(), force = false) {
  const id = buildId(source, assets);
  const pending = jobs.get(id);
  if (pending) return pending;
  const cached = !force && cachedBuild(id);
  if (cached) return Promise.resolve(cached);
  if (jobs.size >= 2) return null;
  const work = compile(source, id, assets).finally(() => jobs.delete(id));
  jobs.set(id, work);
  return work;
}
