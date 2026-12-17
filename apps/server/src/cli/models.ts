import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import {
  levels,
  type Model,
  type Engine,
  type Choice,
} from "../../../models.ts";

const run = promisify(execFile);
const cache = path.resolve(
  import.meta.dirname,
  "../../../../workspace/agy-models.txt",
);
const validId = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,98}$/;
export function agyModels(text: string) {
  const groups = new Map<string, Model>();
  for (const line of text.split(/\r?\n/)) {
    const [slug, label] = line.trim().split(/\t+/);
    if (!validId.test(slug) || !label) continue;
    const suffix = slug.slice(slug.lastIndexOf("-") + 1);
    const level =
      Object.hasOwn(levels, suffix) &&
      label.toLowerCase().endsWith("(" + suffix + ")")
        ? suffix
        : "";
    const id = level ? slug.slice(0, -level.length - 1) : slug;
    const name = level ? label.replace(/\s*\([^()]+\)$/, "") : label;
    const item: Model = groups.get(id) ?? {
      id,
      name,
      levels: [],
      standard: "",
    };
    if (level && !item.levels.includes(level)) item.levels.push(level);
    groups.set(id, item);
  }
  return [...groups.values()].map((m) => {
    m.levels = Object.keys(levels).filter((l) => m.levels.includes(l));
    m.standard = m.levels.includes("medium") ? "medium" : (m.levels[0] ?? "");
    return m;
  });
}
async function load(engine: Engine) {
  if (engine === "agy") {
    try {
      const { stdout } = await run("agy", ["models"], {
        windowsHide: true,
        timeout: 15000,
      });
      const models = agyModels(stdout);
      if (models.length) {
        await writeFile(cache, stdout).catch(() => {});
        return { models, cached: false };
      }
    } catch {}
    const models = agyModels(await readFile(cache, "utf8"));
    return { models, cached: true };
  }
  const file = path.join(
    process.env.CODEX_HOME || path.join(homedir(), ".codex"),
    "models_cache.json",
  );
  const data = JSON.parse(await readFile(file, "utf8")) as {
    models: {
      slug: string;
      display_name: string;
      visibility: string;
      supported_reasoning_levels?: { effort: string }[];
      default_reasoning_level?: string;
    }[];
  };
  const models = data.models
    .filter((m) => m.visibility === "list" && validId.test(m.slug))
    .map((m) => {
      const options = (m.supported_reasoning_levels ?? [])
        .map((l) => l.effort)
        .filter((l) => Object.hasOwn(levels, l));
      return {
        id: m.slug,
        name: m.display_name || m.slug,
        levels: options,
        standard:
          m.default_reasoning_level &&
          options.includes(m.default_reasoning_level)
            ? m.default_reasoning_level
            : (options[0] ?? ""),
      };
    });
  return { models, cached: false };
}
const catalogs = new Map<
  Engine,
  { until: number; value: ReturnType<typeof load> }
>();
export function catalog(engine: Engine) {
  const previous = catalogs.get(engine);
  if (previous && previous.until > Date.now()) return previous.value;
  const value = load(engine);
  catalogs.set(engine, { until: Date.now() + 300000, value });
  value.then(
    (r) => {
      if (r.cached || !r.models.length) catalogs.delete(engine);
    },
    () => catalogs.delete(engine),
  );
  return value;
}
export async function validChoice(c: Choice) {
  if (
    !c ||
    !["agy", "codex"].includes(c.engine) ||
    typeof c.model !== "string" ||
    typeof c.effort !== "string"
  )
    return false;
  if (!c.model) return false;
  try {
    const model = (await catalog(c.engine)).models.find(
      (m) => m.id === c.model,
    );
    return (
      !!model &&
      (model.levels.length ? model.levels.includes(c.effort) : c.effort === "")
    );
  } catch {
    return false;
  }
}
export function modelArgs({ engine, model, effort }: Choice) {
  if (engine === "agy")
    return ["--model", effort ? model + "-" + effort : model];
  return [
    "--model",
    model,
    ...(effort ? ["-c", 'model_reasoning_effort="' + effort + '"'] : []),
  ];
}
