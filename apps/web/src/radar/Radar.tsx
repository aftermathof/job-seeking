import { useEffect, useState } from "react";
import {
  CalendarDays,
  Bell,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Plus,
  ChevronDown,
  Search,
  Trash2,
  Pencil,
  Check,
  X,
  ArrowUpRight,
} from "lucide-react";
import {
  type Application,
  deadlineLabel,
  resultRounds,
  resultSequence,
  toggleRound,
  toggleOffer,
  stages,
  platforms,
  progressStage,
  progressStages,
  today,
  type Stage,
} from "../../../tracking";
import { request, useData } from "./api";
import { navigate } from "../workbench";
import "./radar.css";
import { DeadlineEditor } from "./DeadlineEditor";
import { NotificationSettings } from "./NotificationSettings";
type Form = Partial<Application>;
function Position({
  row,
  refresh,
  disabled,
  onSaved,
}: {
  row: Application;
  refresh: () => Promise<void>;
  disabled: boolean;
  onSaved: (name: string) => void;
}) {
  const [value, setValue] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const cancel = () => {
    setValue(null);
    setError("");
  };
  if (value === null)
    return (
      <div className="radar-position">
        <small>{row.position === "待确认" ? "岗位待补充" : row.position}</small>
        <button
          type="button"
          title="编辑岗位名称"
          disabled={disabled}
          aria-label={`编辑${row.company}岗位名称`}
          onClick={() =>
            setValue(row.position === "待确认" ? "" : row.position)
          }
        >
          <Pencil size={15} />
        </button>
        {row.city && <small>· {row.city}</small>}
      </div>
    );
  return (
    <form
      className="radar-position-edit"
      onSubmit={async (e) => {
        e.preventDefault();
        const position = value.trim();
        if (saving || !position) return;
        if (position === row.position) return cancel();
        setSaving(true);
        try {
          await request("/position", {
            id: row.id,
            previous: row.position,
            position,
          });
          onSaved(position);
          cancel();
          await refresh();
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setSaving(false);
        }
      }}
    >
      <input
        autoFocus
        required
        maxLength={180}
        aria-label="岗位名称"
        placeholder="输入岗位名称"
        value={value}
        disabled={saving}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Escape") {
            e.stopPropagation();
            cancel();
          }
        }}
      />
      <button
        type="submit"
        title="保存岗位名称 (Enter)"
        aria-label="保存岗位名称"
        disabled={!value.trim() || saving || disabled}
      >
        <Check size={18} />
      </button>
      <button
        type="button"
        title="取消 (Esc)"
        aria-label="取消编辑岗位"
        disabled={saving}
        onClick={cancel}
      >
        <X size={17} />
      </button>
      {error && <small role="alert">{error}</small>}
    </form>
  );
}
const blank = (): Form => ({
  company: "",
  position: "",
  platform: "官网",
  date: today(),
  stage: "applied",
});
const sortLabels = { platform: "平台", stage: "当前进度" };
type SortColumn = keyof typeof sortLabels;
const [firstStage, ...laterStages] = progressStages;
const stageOrder: readonly Stage[] = [
  firstStage,
  "pending_confirm",
  ...laterStages,
];

export function Radar() {
  const [notifications, showNotifications] = useState(false);
  const [sort, setSort] = useState<{ column: SortColumn; descending: boolean }>(
    {
      column: "stage",
      descending: true,
    },
  );
  const [editingDDL, setEditingDDL] = useState<number | null>(null);
  const { data, error, refresh } = useData();
  const [draft, set] = useState<Form | null>(null),
    [active, focus] = useState(0);
  const [filter, select] = useState(""),
    [source, platform] = useState(""),
    [query, search] = useState("");
  const [ids, setIds] = useState<number[] | null>(() =>
    JSON.parse(sessionStorage.getItem("seek:filter") || "null"),
  );
  const [message, say] = useState(""),
    [issue, warn] = useState<{ id?: number; text: string }>(),
    [undo, remember] = useState(0),
    [pending, lock] = useState(false);
  const rows = data?.rows ?? [];
  const scoped = rows.filter(
    (r) =>
      (!ids || ids.includes(r.id)) &&
      (!source || source === r.platform) &&
      [r.company, r.position, r.city]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const filtered = filter
    ? scoped.filter((r) => progressStage(r.stage) === filter)
    : scoped;
  if (sort) {
    const rank = (row: Application) =>
      sort.column === "platform"
        ? platforms.indexOf(row.platform)
        : stageOrder.indexOf(progressStage(row.stage));
    filtered.sort((a, b) => (rank(a) - rank(b)) * (sort.descending ? -1 : 1));
  }
  function sortHeader(column: SortColumn) {
    const activeSort = sort?.column === column;
    const Icon = !activeSort
      ? ArrowUpDown
      : sort.descending
        ? ArrowDown
        : ArrowUp;
    const descending = activeSort && !sort.descending;
    const label = sortLabels[column];
    return (
      <button
        type="button"
        className="radar-sort"
        data-active={activeSort}
        aria-label={
          label +
          (activeSort
            ? sort.descending
              ? "，当前降序"
              : "，当前升序"
            : "，未排序")
        }
        title={`按${label}${descending ? "降序" : "升序"}排列`}
        onClick={() => setSort({ column, descending })}
      >
        {label}
        <Icon size={15} aria-hidden="true" />
      </button>
    );
  }
  const chosen = rows.find((r) => r.id === active);
  useEffect(() => {
    sessionStorage.removeItem("seek:filter");
  }, []);
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent("seek:context", {
        detail: {
          selected: chosen && {
            id: chosen.id,
            company: chosen.company,
            position: chosen.position,
            platform: chosen.platform,
            stage: chosen.stage,
            jd: chosen.jd,
          },
          rows: filtered
            .slice(0, 30)
            .map(({ id, company, position, stage, platform }) => ({
              id,
              company,
              position,
              stage,
              platform,
            })),
        },
      }),
    );
  }, [active, data, filter, source, query, ids, sort]);
  async function act(
    path: string,
    body: { id?: number; [key: string]: unknown },
    success: string,
  ) {
    lock(true);
    warn(undefined);
    say("");
    try {
      const result = await request<{
        id?: number;
        message?: string;
        notificationFailed?: boolean;
      }>(path, body);
      if (result?.notificationFailed && result.message)
        warn({ id: result.id, text: result.message });
      if (path === "/archive" && body.restore) remember(0);
      say(result?.message ?? success);
      await refresh();
      return true;
    } catch (e) {
      warn({ id: body.id, text: (e as Error).message });
      return false;
    } finally {
      lock(false);
    }
  }
  function edit(row: Form) {
    setEditingDDL(null);
    say("");
    set(row);
    document.querySelector(".radar")?.scrollTo(0, 0);
  }
  function reset() {
    select("");
    platform("");
    search("");
    setIds(null);
  }
  const fields = [
    ["company", "公司", "如 小米"],
    ["position", "岗位", "如 海外渠道实习生"],
    ["city", "城市", "工作地点"],
    ["url", "岗位链接", "https://…"],
  ] as const;
  return (
    <div className="radar">
      <div className="radar-top">
        <div>
          <span className="radar-kicker">APPLICATIONS / {rows.length}</span>
          <h1>进度雷达<i className="module-title-en">Radar</i></h1>
        </div>
        <div className="radar-buttons">
          {issue && !filtered.some((r) => r.id === issue.id) && (
            <small role="alert">{issue.text}</small>
          )}
          {!!undo && (
            <button
              disabled={pending}
              onClick={() =>
                act("/archive", { id: undo, restore: true }, "已撤销")
              }
            >
              撤销移除
            </button>
          )}
          <button
            aria-expanded={notifications}
            onClick={() => {
              showNotifications(!notifications);
              document.querySelector(".radar")?.scrollTo(0, 0);
            }}
          >
            <Bell size={17} />
            飞书机器人
          </button>
          <button className="primary" onClick={() => edit(blank())}>
            <Plus size={17} />
            记录投递
          </button>
        </div>
      </div>
      {notifications && <NotificationSettings close={() => showNotifications(false)} />}
      {error && <p role="alert">{error}</p>}
      <span role="status" className="sr-only">
        {issue ? "" : message}
      </span>
      {draft && (
        <form
          className="radar-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await act("", draft, "记录已保存")) {
              set(null);
              reset();
            }
          }}
        >
          <h3>{draft.id ? "编辑进度" : "新投递"}</h3>
          <div className="radar-fields">
            {fields.map(([key, title, placeholder]) => (
              <label key={key}>
                {title}
                <input
                  value={draft[key] ?? ""}
                  placeholder={placeholder}
                  type={key === "url" ? "url" : "text"}
                  required={key === "company" || key === "position"}
                  onChange={(e) => set({ ...draft, [key]: e.target.value })}
                />
              </label>
            ))}
            <label>
              平台
              <select
                value={draft.platform}
                onChange={(e) => set({ ...draft, platform: e.target.value })}
              >
                {platforms.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </label>
            <label>
              进度
              <select
                value={draft.stage}
                onChange={(e) =>
                  set({ ...draft, stage: e.target.value as Stage })
                }
              >
                {draft.stage &&
                  !progressStages.some((s) => s === draft.stage) && (
                    <option hidden value={draft.stage}>
                      {stages[draft.stage]}
                    </option>
                  )}
                {progressStages.map((s) => (
                  <option key={s} value={s}>
                    {stages[s]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              DDL
              <input
                type="datetime-local"
                step={60}
                value={draft.deadline ?? ""}
                onChange={(e) => set({ ...draft, deadline: e.target.value })}
              />
            </label>
            <label>
              职位描述 JD
              <textarea
                value={draft.jd ?? ""}
                onChange={(e) => set({ ...draft, jd: e.target.value })}
              />
            </label>
            {draft.stage === "offer" && (
              <label>
                薪酬与福利
                <textarea
                  value={draft.details ?? ""}
                  onChange={(e) => set({ ...draft, details: e.target.value })}
                />
              </label>
            )}
          </div>
          <div className="radar-buttons">
            <button type="button" onClick={() => set(null)}>
              取消
            </button>
            <button className="primary" disabled={pending}>
              保存
            </button>
          </div>
        </form>
      )}
      {data && (
        <>
          <div className="radar-filter">
            <label>
              <Search size={16} />
              <input
                value={query}
                onChange={(e) => search(e.target.value)}
                placeholder="搜索公司、岗位、城市"
              />
            </label>
            <select
              aria-label="平台"
              value={source}
              onChange={(e) => platform(e.target.value)}
            >
              <option value="">全部平台</option>
              {platforms.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
            <button onClick={() => navigate(4)}>
              Offer 看板 <ArrowUpRight size={15} />
            </button>
          </div>
          <div
            className="progress-tabs"
            role="group"
            aria-label="按当前进度筛选"
          >
            {(["", ...progressStages] as const).map((s) => (
              <button
                key={s}
                aria-pressed={filter === s}
                title={
                  s === "withdrawn"
                    ? "我拒绝了 Offer，计入累计 Offer"
                    : s === "rejected"
                      ? "公司未通过"
                      : undefined
                }
                onClick={() => {
                  select(s);
                  if (!s) setIds(null);
                }}
              >
                {s ? stages[s] : "全部"}
                <span>
                  {s
                    ? scoped.filter((r) => progressStage(r.stage) === s).length
                    : scoped.length}
                </span>
              </button>
            ))}
          </div>
          {(source || query) && (
            <div className="radar-note">
              筛选结果 · {filtered.length} 个岗位
              <button onClick={reset}>清除筛选</button>
            </div>
          )}
          {!filtered.length && (
            <div className="radar-empty">
              <h2>{rows.length ? "没有符合条件的岗位" : "从第一份投递开始"}</h2>
              <p>
                {rows.length
                  ? "请修改关键词或清除筛选。"
                  : "点击右上角「记录投递」添加岗位。"}
              </p>
            </div>
          )}
          {filtered.length > 0 && (
            <div className="radar-grid headings">
              <span>公司 / 岗位</span>
              {sortHeader("platform")}
              {sortHeader("stage")}
              <span className="radar-date-heading">DDL</span>
            </div>
          )}
          {filtered.map((r) => (
            <div key={r.id} className="radar-record">
              <div className="radar-grid" onClick={e=>{
                if ((e.target as Element).closest("button,select,form,input,textarea,a,label,[role=button]")) return;
                if (window.getSelection()?.toString()) return;
                focus(active===r.id?0:r.id);
              }}>
                <div>
                  <button
                    aria-expanded={r.id === active}
                    onClick={() => focus(active === r.id ? 0 : r.id)}
                  >
                    <ChevronDown size={15} />
                    <b>{r.company}</b>
                  </button>
                  <Position
                    key={r.position}
                    row={r}
                    refresh={refresh}
                    disabled={pending}
                    onSaved={(position) =>
                      set((d) => (d?.id === r.id ? { ...d, position } : d))
                    }
                  />
                </div>
                <select
                  aria-label={"投递平台 · " + r.company}
                  disabled={pending}
                  value={r.platform}
                  onChange={(e) =>
                    act(
                      "",
                      { id: r.id, platform: e.target.value, date: r.date },
                      "平台已更新",
                    )
                  }
                >
                  {platforms.map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
                <select
                  aria-label={r.company + "阶段"}
                  className={"stage stage-" + progressStage(r.stage)}
                  disabled={pending}
                  value={progressStage(r.stage)}
                  onChange={(e) =>
                    act(
                      "",
                      {
                        id: r.id,
                        stage: e.target.value,
                        date: today(),
                      },
                      "阶段已更新",
                    )
                  }
                >
                  {r.stage === "pending_confirm" && (
                    <option hidden value={r.stage}>
                      {stages[r.stage]}
                    </option>
                  )}
                  {progressStages.map((s) => (
                    <option key={s} value={s}>
                      {stages[s]}
                    </option>
                  ))}
                </select>
                <div className="radar-date">
                  <button
                    type="button"
                    className="ddl-trigger"
                    disabled={pending}
                    aria-label={
                      r.company +
                      " · " +
                      r.position +
                      " · " +
                      deadlineLabel(r.deadline)
                    }
                    title={r.deadline?.replace("T", " ") || "设置截止时间"}
                    aria-expanded={editingDDL === r.id}
                    onClick={() => {
                      if (editingDDL === r.id) return setEditingDDL(null);
                      setEditingDDL(r.id);
                    }}
                  >
                    <CalendarDays size={16} />
                    {r.deadline ? (
                      <time dateTime={r.deadline}>
                        {deadlineLabel(r.deadline)}
                      </time>
                    ) : (
                      "设置 DDL"
                    )}
                  </button>
                  <button
                    className="radar-delete"
                    aria-label={`删除 ${r.company} · ${r.position}`}
                    title="删除记录，可撤销"
                    disabled={pending}
                    onClick={async () => {
                      if (
                        await act(
                          "/archive",
                          { id: r.id },
                          "已移除 " + r.company + " 的投递记录",
                        )
                      ) {
                        if (active === r.id) focus(0);
                        remember(r.id);
                      }
                    }}
                  >
                    <Trash2 size={17} aria-hidden="true" />
                  </button>
                </div>
              </div>
              {issue?.id === r.id && (
                <small className="radar-row-error" role="alert">
                  {issue.text}
                </small>
              )}
              {editingDDL === r.id && (
                <DeadlineEditor
                  value={r.deadline || ""}
                  disabled={pending}
                  cancel={() => setEditingDDL(null)}
                  save={async (deadline) => {
                    if (
                      await act(
                        "/deadline",
                        { id: r.id, previous: r.deadline, deadline },
                        deadline ? "DDL 已保存" : "DDL 已清除",
                      )
                    )
                      setEditingDDL(null);
                  }}
                />
              )}
              {active === r.id && (
                <div className="radar-detail">
                  <fieldset className="interview-checks" disabled={pending}>
                    <legend>结果</legend>
                    {resultRounds.map((name, index) => (
                      <div key={name}>
                        {(["P", "F"] as const).map((result) => (
                          <label key={result}>
                            <input
                              type="checkbox"
                              checked={resultSequence(r.outcome)[index] === result}
                              onChange={() =>
                                act(
                                  "/outcome",
                                  {
                                    id: r.id,
                                    previous: r.outcome,
                                    outcome: toggleRound(
                                      r.outcome,
                                      index,
                                      result,
                                    ),
                                  },
                                  "结果已保存",
                                )
                              }
                            />
                            {name}
                            {result === "P" ? "过" : "挂"}
                          </label>
                        ))}
                      </div>
                    ))}
                    <label>
                      <input
                        type="checkbox"
                        checked={!!r.outcome?.endsWith("O")}
                        onChange={() =>
                          act(
                            "/outcome",
                            {
                              id: r.id,
                              previous: r.outcome,
                              outcome: toggleOffer(r.outcome),
                            },
                            "Offer 结果已保存",
                          )
                        }
                      />
                      拿到 Offer
                    </label>
                  </fieldset>
                  <div className="radar-buttons">
                    <button
                      className="primary"
                      onClick={() =>
                        navigate(1, {
                          company: r.company,
                          position: r.position,
                          jd: r.jd,
                        })
                      }
                    >
                      模拟面试
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </>
      )}
    </div>
  );
}
