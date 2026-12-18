# Offer来

Offer来是一款在本机运行的个人求职工作台。你可以为简历定稿，用指定版本练习面试，按岗位记录投递进度，再到 Offer 看板查看每一轮的通过情况。浏览器和 Windows 桌面版共用同一份数据。

只想管理投递？启动后直接打开 [进度雷达](http://127.0.0.1:5173/radar)，点击 **记录投递**。手动登记无需配置 AI、XeLaTeX 或飞书。

## 在本机启动

安装 Node.js 26 和 npm。Windows 用户建议把项目放在桌面或文档目录。复盘文件会写入项目目录，请避开 AppData、系统目录和程序安装目录。

首次使用时，在项目根目录打开 PowerShell，依次运行以下命令。

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd start
```

看到终端输出本机地址后，打开 [Offer 海](http://127.0.0.1:5173/)。保持终端运行，按 `Ctrl+C` 停止服务。下次启动只需运行 `npm.cmd start`。

已安装 [Windows 桌面版](docs/Windows.md) 的用户可以直接双击 **Offer来**。启动器会复用或启动本机服务。关闭桌面窗口后，服务仍会运行。

## 选择工作区

从 **Offer 海** 点击岛屿进入工作区。点击画面或按 `Esc` 可跳过动画。进入后可通过顶栏切换模块。刷新页面会保留当前模块，重开桌面版会回到首页。

| 工作区 | 可以做什么 |
| --- | --- |
| [简历工坊](http://127.0.0.1:5173/resume) | 导入 UTF-8 编码的 `.tex` 或含文本层的 PDF，编辑源码并预览。导出 PDF 或自动裁去上下留白的首页 PNG，按版本查看定稿。 |
| [投递发射台](http://127.0.0.1:5173/apply) | 搜索企业、维护招聘链接和目标岗位。打开官网自行投递，或为 Boss 直聘和实习僧准备招呼语与简历截图。 |
| [进度雷达](http://127.0.0.1:5173/radar) | 手动登记岗位、当前进度和截止时间。展开岗位可勾选各轮结果，也可带入公司、岗位和职位描述开始模拟面试。 |
| [模拟面试](http://127.0.0.1:5173/mock) | 练习 AI 面、HR 面、业务面或压力面。逐题查看评分、参考答案和改进建议。结束后自动归档复盘，可另存到 Obsidian。 |
| [Offer 看板](http://127.0.0.1:5173/offers) | 查看简历筛选和各轮面试的通过情况。点击统计项查看对应岗位。 |

### 为什么改了进度，看板数字没变？

**当前进度** 记录岗位现在到了哪一步。**结果** 记录你通过了哪一轮。看板的「已投递」包含所有未删除的岗位，其他统计只读取 **结果**。

例如，收到一面邀请后，可以把进度改为 **面试**。要让看板计入一面，还需展开该岗位，勾选 **简历过**。收到录用通知后，勾选 **拿到 Offer** 才会计入 Offer。

### 模拟面试用哪份简历？

在简历工坊点击 **确认定稿**，工作台会保存当时的源码、图片、PDF 和正文。后续编辑草稿不会改动定稿。模拟面试默认使用最新定稿，也可以选择历史版本。没有定稿时，需先定稿或勾选 **仅本次允许使用未确认草稿**。

导入 PDF 时，工作台会提取文字并重新排版。采纳导入会替换当前草稿，建议先导出旧草稿。扫描件需先识别文字。图片管理、源码定位和面试复盘的详细步骤见[操作指南](docs/操作指南.md)。

## 按需配置

### 飞书机器人

飞书通知默认关闭。打开 **进度雷达**，点击右上角 **记录投递** 左侧的 **飞书机器人**。

1. 勾选 **开启飞书通知**，选择通知方式。
2. 使用自定义机器人时，粘贴完整的 Webhook 地址。使用应用机器人时，先在本机授权 `lark-cli`，再填写以 `oc_` 开头的群 ID。
3. 点击 **保存设置**。更换机器人时，填入新值再保存。输入框留空会保留所选通道的原配置。

工作台只显示目标尾号。Webhook 地址和群 ID 分别保存在 `.env.local` 的 `FEISHU_WEBHOOK_URL` 和 `LARK_CHAT_ID` 中。

开启后，新增投递或变更阶段会推送平台、公司、岗位、进度和日期。**待确认** 阶段不推送。更换机器人不会补发历史记录。

### AI 对话与面试

在本机安装并登录 `agy` 或 `codex`。工作台通过本机 CLI 调用模型，无需在项目中配置模型 API Key。所选 CLI 可能将简历、职位描述和对话发送给模型服务。

- 按 `Ctrl+/` 开关 Copilot。点击模型名称切换引擎和模型。模拟面试可以单独设置。
- 切换模块默认新开对话。后台回复仍保存到原会话。点击 **历史** 可继续或删除对话。
- 在简历工坊下方的对话框输入 `/`，可选择 [9 项 ASu 技能](apps/asu.ts)，例如用 `/job-match` 对照职位描述检查简历。

项目内置这 9 项技能的 [`SKILL.md` 指令](apps/server/vendor/asu-skills/skills)，无需另装 ASu-skills。工作台优先读取本机同名技能，找不到可用内容时再读取内置版本。内置指令用于 AI 对话，不包含上游的独立脚本、模板和参考资料。指令来自 [Hisn00w/ASu-skills](https://github.com/Hisn00w/ASu-skills/tree/0426768cd7a3bce1b6722470d2b45290c55094ca)

模拟面试复盘会同时加载 `interview` 和 [`obsidian-markdown`](apps/server/vendor/obsidian-skills/skills/obsidian-markdown/SKILL.md)。即使没有安装 Obsidian 插件，工作台也会使用内置指令，并将生成的 Markdown 复盘保存到 `History/`。内置的 Markdown 指令和语法参考来自 [Obsidian Skills](https://github.com/obsidianmd/obsidian-skills/tree/1.2.3/plugins/obsidian/skills/obsidian-markdown)。

### 简历编译

仅编译可信的 LaTeX 源码。安装 XeLaTeX、模板所需的宏包和字体。工作台优先使用 `workspace/tools/texlive/bin/windows/xelatex.exe`，也可以通过系统 `PATH` 提供 `xelatex` 和 `synctex`。

运行 `npm.cmd run tex:check` 后，打开 `workspace/tools/smoke/sample.pdf` 检查中文排版。失败时查看同目录的 `compile.log`，再按 [XeLaTeX 中文排版诊断](docs/操作指南.md#xelatex-中文排版诊断) 排查。

### 招聘平台辅助发送

Boss 直聘和实习僧的辅助发送需要 Chrome 和本机 `cua-driver`。在 **CUA 会话** 中手动完成登录和验证。确认发送前，逐项核对收件人、招呼语和截图。

确认后会实际发送消息。点击 **立即急停** 可停止后续发送，已发送的消息无法撤回。发送后仍需到 **进度雷达** 手动登记。工作台不会自动巡检招聘平台或邮箱。

## 备份与分享

备份前先停止本机服务。浏览器和桌面版使用相同的数据目录，只需备份一份。

| 位置 | 内容 |
| --- | --- |
| `workspace/` | 简历草稿和定稿、SQLite 数据库、面试记录、Copilot 会话、配置及本机工具 |
| `History/` | 面试结束后自动归档的 Markdown 复盘 |
| `.env.local` | 飞书机器人地址和群 ID |
| 自选导出目录 | 另存的复盘、简历 PDF 和截图 |

分享源码时，保留 `apps/` 下的源码与静态素材、`docs/`、`scripts/`、根目录说明、包清单、锁文件和 `.gitignore`。排除上表中的私人数据、`node_modules/` 和 `dist/`。

[企业目录](apps/web/src/companies.ts)预置 54 家企业。增删改后，首页和投递发射台使用本机数据库中的名单。图标从本地加载，来源见[企业与图标说明](apps/web/BRANDS.md)。第三方商标、角色和素材归各自权利人所有，公开分发前需核对授权。

## 开发与验证

[React 前端](apps/web/src/)使用 Vite 构建。[Express 服务](apps/server/src/index.ts) 监听 `127.0.0.1:5173`，提供本地 API 和构建后的页面。[CLI 桥接层](apps/server/src/cli/)负责调用本机 AI 工具。前后端共用[页面路由](apps/routes.ts)、[模型选项](apps/models.ts)和[投递统计逻辑](apps/flow.ts)。

开发服务与日常服务共用端口 5173，同一时间只运行一个。更新前端后，重新构建并刷新窗口。更新服务端后，重启本机服务。

| 命令 | 用途 |
| --- | --- |
| `npm.cmd run dev` | 启动带 Vite 的开发服务 |
| `npm.cmd run typecheck` | 检查服务端和前端的 TypeScript 类型 |
| `npm.cmd test` | 测试企业资源、投递队列、面试、通知、进度和看板统计 |
| `npm.cmd run build` | 生成浏览器和桌面版共用的 `apps/web/dist/` |
| `npm.cmd run tex:check` | 检查中文字体和常用 LaTeX 宏包 |
| `npm.cmd run resume:check` | 检查简历编译、图片、缓存、源码定位和定稿 |
