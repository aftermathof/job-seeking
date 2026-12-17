import { join, resolve } from "node:path";
import {
  mkdirSync,
  writeFileSync,
  copyFileSync,
  mkdtempSync,
  rmSync,
  readFileSync,
} from "node:fs";
import { typeset, engine } from "../apps/server/src/resume/compiler.ts";
const smoke = resolve(import.meta.dirname, "../workspace/tools/smoke");
mkdirSync(smoke, { recursive: true });
const temp = mkdtempSync(join(smoke, "xelatex-"));
const sample = String.raw`\documentclass{article}
\usepackage{fontspec,xeCJK,xcolor,graphicx,fontawesome5,titlesec,enumitem,hyperref}
\setmainfont{Times New Roman}
\setCJKmainfont{Microsoft YaHei}
\begin{document}
\faEnvelope\ 中文测试 · XeLaTeX
\end{document}`;
console.log("XeLaTeX", engine);
const log = join(smoke, "compile.log");
try {
  writeFileSync(join(temp, "main.tex"), sample);
  const result = await typeset(temp);
  writeFileSync(log, result.stdout + "\n" + result.stderr);
  if (
    !readFileSync(join(temp, "main.pdf"))
      .subarray(0, 5)
      .equals(Buffer.from("%PDF-"))
  )
    throw Error("PDF 文件无效。");
  if (/Missing character:/.test(result.stdout))
    throw Error("排版中存在缺字，请检查字体。");
  copyFileSync(join(temp, "main.tex"), join(smoke, "sample.tex"));
  const dest = join(smoke, "sample.pdf");
  copyFileSync(join(temp, "main.pdf"), dest);
  console.log("中文及常用简历宏包编译通过", dest);
} catch (error) {
  const body = [error.stdout, error.stderr, error.message]
    .filter(Boolean)
    .join("\n");
  writeFileSync(log, body);
  console.error(body.slice(-800), "\n请检查 XeLaTeX 安装与编译日志", log);
  process.exitCode = 1;
} finally {
  rmSync(temp, { recursive: true, force: true, maxRetries: 2 });
}
