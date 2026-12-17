const preamble = String.raw`\documentclass[11pt,a4paper]{article}
\usepackage[margin=18mm]{geometry}
\usepackage{fontspec,xeCJK,xcolor}
\setmainfont{Arial}
\setCJKmainfont{Microsoft YaHei}
\definecolor{sea}{HTML}{194C94}
\pagestyle{empty}
\setlength{\parindent}{0pt}
\setlength{\parskip}{5pt}
\newcommand{\heading}[1]{%
  \par\vspace{8pt}{\large\bfseries\color{sea}#1}
  \par\vspace{-6pt}{\color{sea}\hrule}\vspace{5pt}}
\begin{document}
`;
export const template =
  preamble +
  String.raw`% 请替换方括号内的内容
{\Huge\bfseries [姓名]}\hfill{\large [求职方向]}

[手机号] \quad [邮箱] \quad [城市]

\heading{教育背景}
\textbf{[学校名称] · [专业]} \hfill [起止日期]

[学历、相关课程或研究方向]

\heading{实习经历}
\textbf{[公司名称] · [岗位]} \hfill [起止日期]

[说明你承担的任务、采取的行动和已核实的结果。]

\heading{项目经历}
\textbf{[项目名称]} \hfill [起止日期]

[写明项目目标、个人贡献及可以说明结果的证据。]

\heading{专业技能}
[语言能力、工具和相关证书]
\end{document}`;
const special: Record<string, string> = {
  "\\": "\\textbackslash{}",
  "~": "\\textasciitilde{}",
  "^": "\\textasciicircum{}",
};
export function textToTex(text: string) {
  return (
    preamble +
    text
      .trim()
      .split(/\n+/)
      .map((line) =>
        line.trim().replace(/[\\{}%&#$~^_]/g, (c) => special[c] ?? "\\" + c),
      )
      .join("\n\n") +
    "\n\\end{document}"
  );
}
