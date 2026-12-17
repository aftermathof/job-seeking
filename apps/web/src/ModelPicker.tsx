import { useId, useEffect, useState, useRef } from "react";
import { Check, ChevronDown, SlidersHorizontal, Search } from "lucide-react";
import {
  defaults,
  startingModels,
  providers,
  levels,
  type Engine,
  type Model,
  type Choice,
} from "../../models";
import "./picker.css";
type Catalog = { models: Model[]; cached: boolean };
export function ModelPicker({
  scene,
  current,
  busy,
  apply,
}: {
  scene?: string;
  current: Choice;
  busy: boolean;
  apply: (value: Choice) => void;
}) {
  const rangeId=useId();
  const [draft, edit] = useState<Choice | null>(null);
  const [query, search] = useState("");
  const [lists, setLists] = useState<Partial<Record<Engine, Catalog | null>>>(
    {},
  );

  const button = useRef<HTMLButtonElement>(null);
  const selected = draft ?? current;
  const { engine, model, effort } = selected;
  const list = lists[engine],
    items = list?.models ?? [];
  const item = items.find((m) => m.id === model);
  const visible = items.filter((m) =>
    (m.name + " " + m.id).toLowerCase().includes(query.trim().toLowerCase()),
  );
  const start = startingModels[engine];
  const name = item?.name ?? (model === start.id ? start.name : model);
  const strength = levels[effort] ?? "固定";
  useEffect(() => {
    if (list !== undefined) return;
    const controller = new AbortController();
    fetch("/api/models/" + engine, { signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((data) => setLists((prev) => ({ ...prev, [engine]: data })))
      .catch(() => {
        if (!controller.signal.aborted)
          setLists((prev) => ({ ...prev, [engine]: null }));
      });
    return () => controller.abort();
  }, [engine, list]);
  function close() {
    edit(null);
    search("");
    button.current?.focus();
  }
  function pick(m: Model) {
    edit({
      engine,
      model: m.id,
      effort: m.levels.includes(effort) ? effort : m.standard,
    });
  }
  return (
    <div
      className="model-picker"
      onKeyDown={(e) => {
        if (draft && e.key === "Escape") {
          e.stopPropagation();
          close();
        }
      }}
    >
      <button
        type="button"
        className="model-trigger"
        ref={button}
        aria-expanded={!!draft}
        disabled={busy}
        onClick={() => (draft ? close() : edit(current))}
      >
        <SlidersHorizontal size={16} />
        <span>
          {name} · {strength}
        </span>
        <ChevronDown size={16} />
      </button>
      {draft && (
        <div className="model-panel">
          {scene && (
            <div className="model-heading">
              <strong>{scene}</strong>
            </div>
          )}
          <div className="model-caption">
            {providers[engine]} · {name} · 推理强度 {strength}
          </div>
          <div className="providers">
            {(["codex", "agy"] as const).map((v) => (
              <button
                key={v}
                aria-pressed={engine === v}
                onClick={() => {
                  if (v !== engine)
                    edit(v === current.engine ? current : defaults(v));
                  search("");
                }}
              >
                {providers[v]}
              </button>
            ))}
          </div>
          <label className="model-search">
            <Search size={16} />
            <input
              placeholder="搜索模型"
              aria-label="搜索模型"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <div className="model-options" key={engine} aria-label="模型列表">
            {list === undefined ? (
              <p role="status">正在读取本机模型…</p>
            ) : !items.length ? (
              <p>
                未能读取模型列表{" "}
                <button
                  onClick={() => {
                    setLists((prev) => ({ ...prev, [engine]: undefined }));
                  }}
                >
                  重试
                </button>
              </p>
            ) : !visible.length ? (
              <p>没有匹配的模型</p>
            ) : (
              visible.map((m) => (
                <button
                  key={m.id}
                  aria-pressed={model === m.id}
                  onClick={() => pick(m)}
                >
                  {m.name}
                  {model === m.id && <Check size={16} />}
                </button>
              ))
            )}
          </div>
          {list?.cached && <small>当前使用上次读取的模型列表</small>}
          <div className="effort">
            <label htmlFor={rangeId}>推理强度</label>
            {item?.levels.length ? (
              <>
                <input
                  id={rangeId}
                  type="range"
                  min="0"
                  max={item.levels.length - 1}
                  step="1"
                  disabled={item.levels.length === 1}
                  value={Math.max(0, item.levels.indexOf(effort))}
                  aria-valuetext={levels[effort]}
                  onChange={(e) =>
                    edit({
                      ...draft,
                      effort: item.levels[Number(e.currentTarget.value)],
                    })
                  }
                />
                <output>{levels[effort]}</output>
              </>
            ) : (
              <small>
                {item
                  ? "模型固定"
                  : list === undefined
                    ? strength
                    : "模型不可用"}
              </small>
            )}
            <button
              disabled={
                !item || (!!item.levels.length && !item.levels.includes(effort))
              }
              onClick={() => {
                apply(draft);
                close();
              }}
            >
              完成
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
