import { historyRouter } from "./cli/history.ts";
import { modulePaths } from "../../routes.ts";
import { applyRouter } from "./apply/index.ts";
import { resumeRouter } from "./resume/index.ts";
import { mockRouter } from "./mock/index.ts";
import { trackerRouter } from "./tracker/index.ts";
import { catalog, validChoice } from "./cli/models.ts";
import { defaults } from "../../models.ts";
import express from "express";
import path from "node:path";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { promptFor, tasks } from "./cli/tasks.ts";
import { runCli } from "./cli/chat.ts";
const root = path.resolve(import.meta.dirname, "../../..");
const web = path.join(root, "apps/web");
const cwd = path.join(root, "workspace/chat");
mkdirSync(cwd, { recursive: true });
const prefs = path.join(root, "workspace/settings.json");
const app = express();
app.disable("x-powered-by");
const port = 5173;
app.use((req, res, next) => {
  if (
    !["localhost:5173", "127.0.0.1:5173"].includes(req.headers.host ?? "") ||
    (req.method !== "GET" &&
      (req.headers.origin !== "http://" + req.headers.host ||
        !req.is("application/json")))
  )
    return res.sendStatus(403);
  next();
});
app.use("/api", (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
app.use("/api", express.json({ limit: "24mb" }));
app.use("/api", ((err, _req, res, _next) => {
  res.status(err.status === 413 ? 413 : 400).json({
    error: err.status === 413 ? "文件太大，请压缩后导入" : "请求格式无效",
  });
}) as express.ErrorRequestHandler);
app.use("/api/copilot", historyRouter);
app.use("/api/resume", resumeRouter);
app.use("/api/mock", mockRouter);
app.use("/api/apply", applyRouter);
app.use("/api/tracker", trackerRouter);

// Older installations stored an empty model to defer selection to the CLI.
function loadSettings(migrate = false) {
  const exists = existsSync(prefs);
  const saved = exists ? JSON.parse(readFileSync(prefs, "utf8")) : {};
  let changed = false;
  saved.choices ??= {};
  for (const key of ["chat", "mock"]) {
    const engine = saved[key] === "codex" ? "codex" : "agy";
    saved[key] = engine;
    if (!saved.choices[key]?.model) {
      saved.choices[key] = defaults(engine);
      changed = true;
    }
  }
  if (migrate && exists && changed) writeFileSync(prefs, JSON.stringify(saved));
  return saved;
}
loadSettings(true);
app.get("/api/settings", (_, res) => res.json(loadSettings()));
app.get("/api/models/:engine", async (req, res) => {
  const engine = req.params.engine;
  if (engine !== "agy" && engine !== "codex") return res.sendStatus(400);
  try {
    res.json(await catalog(engine));
  } catch {
    res.sendStatus(503);
  }
});
app.post("/api/settings", async (req, res) => {
  const { chat, mock, reduced } = req.body;
  if (
    ![chat, mock].every((v) => v === "agy" || v === "codex") ||
    typeof reduced !== "boolean"
  )
    return res.sendStatus(400);
  const choices = req.body.choices ?? {
    chat: defaults(chat),
    mock: defaults(mock),
  };
  for (const key of ["chat", "mock"] as const) {
    const c = choices?.[key];
    if (c?.engine !== req.body[key] || !(await validChoice(c)))
      return res.sendStatus(400);
  }
  writeFileSync(prefs, JSON.stringify({ chat, mock, reduced, choices }));
  res.sendStatus(204);
});
let active = false;
app.post("/api/chat", async (req, res) => {
  const { engine, messages, scene, task = "", context = null } = req.body;
  if (
    !["agy", "codex"].includes(engine) ||
    (task !== "" && !tasks.includes(task)) ||
    JSON.stringify({ messages, context }).length > 500000 ||
    typeof scene !== "string" ||
    scene.length > 32 ||
    !Array.isArray(messages) ||
    !messages.length ||
    messages.length > 16 ||
    messages.some(
      (m) =>
        !m ||
        typeof m.text !== "string" ||
        !["user", "assistant"].includes(m.role),
    )
  )
    return res.sendStatus(400);
  const choice =
    !req.body.model && !req.body.effort
      ? defaults(engine)
      : {
          engine,
          model: req.body.model ?? "",
          effort: req.body.effort ?? "",
        };
  if (!(await validChoice(choice))) return res.sendStatus(400);
  if (res.destroyed) return;
  if (active) return res.sendStatus(409);
  active = true;
  res.on("close", () => {
    active = false;
  });
  res.set({ "Content-Type": "text/event-stream", "Cache-Control": "no-store" });
  res.flushHeaders();
  const abort = new AbortController();
  res.on("close", () => abort.abort());
  const emit = (event: object) => {
    if (!res.destroyed && !res.writableEnded)
      res.write("data: " + JSON.stringify(event) + "\n\n");
  };
  try {
    await runCli(
      choice,
      promptFor(task, scene, messages, context),
      cwd,
      abort.signal,
      (text) => emit({ text }),
    );
    emit({ done: true });
  } catch (e) {
    emit({ error: (e as Error).message });
  } finally {
    res.end();
  }
});
if (process.argv.includes("--dev")) {
  const { createServer } = await import("vite");
  app.use(
    (
      await createServer({
        root: web,
        server: {
          middlewareMode: true,
          fs: {
            strict: true,
            allow: [
              web,
              path.join(root, "apps/models.ts"),
              path.join(root, "apps/tracking.ts"),
              path.join(root, "apps/flow.ts"),
              path.join(root, "apps/rounds.ts"),
              path.join(root, "apps/routes.ts"),
              path.join(root, "apps/resume-template.ts"),
              path.join(root, "node_modules"),
            ],
          },
        },
      })
    ).middlewares,
  );
} else {
  const dist = path.join(web, "dist");
  app.use((req, res, next) => {
    if (req.path === "/" || req.path.endsWith(".html") || modulePaths.includes(req.path)) res.set("Cache-Control", "no-store");
    next();
  });
  app.use(express.static(dist));
  app.get(modulePaths, (_, res) => res.sendFile(path.join(dist, "index.html")));
}
app.listen(port, "127.0.0.1", () =>
  console.log("Offer来 http://127.0.0.1:" + port),
);
