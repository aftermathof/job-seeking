# Offer来

个人求职工作台，支持在浏览器或 Windows 桌面窗口中使用。简历、模拟面试、投递记录和 Offer 看板共用本机数据。

## 快速开始

将项目放在普通用户目录，例如桌面或文档。Windows 下请避开 AppData、系统目录和程序安装目录，复盘功能禁止向这些位置写入。使用 Node.js 26 和 npm，在项目根目录执行以下命令。Windows PowerShell 可使用 `npm.cmd`。

```sh
npm ci
npm run build
npm start
```

打开 [本机工作台](http://127.0.0.1:5173)。开发时用 `npm run dev` 启动带 Vite 的服务。两个入口共用端口 5173，同时只运行一个。按 Ctrl+C 停止服务。

## 使用工作台

| 入口 | 用途 |
| --- | --- |
| `/` Offer 海 | 点击岛屿进入模块，点击或按 Esc 跳过下潜动画。可按赛道查看企业或搜索全部入口。 |
| `/resume` 简历工坊 | 文件树默认收起。导入 LaTeX 或带文本层的 PDF，编辑源码、预览并导出 PDF 或自动裁去上下多余留白的首页 PNG。在「定稿版本」窗口逐版查看 PDF。 |
| `/mock` 模拟面试 | 默认使用最新定稿，按岗位和轮次练习。逐题评分并提供参考答案，结束后自动归档至 `History/`，点击面试记录阅读复盘。 |
| `/apply` 投递发射台 | 管理企业链接和目标岗位。官网自行投递，Boss 直聘和实习僧支持预览后确认发送。 |
| `/radar` 进度雷达 | 手动登记投递、阶段、截止时间、简历筛选和面试结果。 |
| `/offers` Offer 看板 | 汇总未删除岗位，仅按岗位展开区勾选的「结果」统计流向，与当前进度无关。 |

刷新工作台会停留在当前模块，重新打开桌面端会回到「Offer 海」。按 Ctrl+/ 展开或收起全局 Copilot。对话按会话保存在本机 SQLite，切换模块默认新开对话。模型左侧可查看、继续或删除历史。简历工坊下方输入 `/` 可选择九项 ASu 技能。使用步骤和常见问题见[操作指南](docs/操作指南.md)。桌面封装见 [Windows 桌面版](docs/Windows.md)。

## 按需配置

- **简历编译**需要 XeLaTeX 和模板使用的宏包、字体。优先使用 `workspace/tools/texlive/bin/windows/xelatex.exe`，也可以通过系统 PATH 提供 `xelatex` 和 `synctex`。编译前核对源码，只使用可信模板。
- **AI 对话和面试**需要本机已安装并登录的 `agy` 或 `codex`。引擎和模型可在界面切换。CLI 可能把简历、JD 和对话发送给所选模型服务。工作台不要求配置模型 API Key。
- **辅助发送**需要 Chrome 和 `cua-driver`。登录和验证由本人完成。确认会实际发送消息，发送后需自行登记进度。
- **飞书通知**默认关闭。已启用的本地配置使用 `.env.local` 中的 `FEISHU_WEBHOOK_URL`，CLI 通道使用 `LARK_CHAT_ID` 和已授权的 `lark-cli`。仅新增投递或阶段变化触发，待确认阶段除外。当前界面没有通知设置入口。

## 开发与验证

| 命令 | 检查范围 |
| --- | --- |
| `npm run typecheck` | 服务端和前端 TypeScript |
| `npm test` | 企业资源、投递队列、面试、通知、阶段和统计 |
| `npm run build` | 生成浏览器和桌面端共用的 `apps/web/dist/` |
| `npm run tex:check` | 本机中文字体和常用 LaTeX 宏包 |
| `npm run resume:check` | 简历编译、图片、缓存、定位和定稿 |

React 界面和静态资源位于 `apps/web/`，Express 服务和 CLI 桥接位于 `apps/server/`。共享路由、模型选项和统计逻辑位于 `apps/*.ts`。检查及资源生成工具位于 `scripts/`。

## 数据与分发

- `workspace/` 保存简历、投递记录、面试、Copilot 会话、配置和本机工具。停止服务后单独备份此目录、`History/`、`.env.local` 和自选目录中的复盘。不要将它们提交或打包上传。
- 发布源码时仅包含 `apps/` 下的源码与静态素材、`docs/`、`scripts/`、根目录说明、包清单、锁文件及 `.gitignore`。依赖目录、`dist/` 和本地数据不随源码分发。
- [企业目录](apps/web/src/companies.ts)预置 54 家企业，后续增删改按本机数据库显示，图标在本地加载，来源见[企业与图标说明](apps/web/BRANDS.md)。第三方商标、角色和相关素材的权利归各自权利人所有，公开分发前请核对授权。
