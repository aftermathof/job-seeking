import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Clock3 } from "lucide-react";
import { today, validDeadline } from "../../../tracking";

const two = (n: number) => String(n).padStart(2, "0");
export function DeadlineEditor({
  value,
  disabled,
  cancel,
  save,
}: {
  value: string;
  disabled: boolean;
  cancel: () => void;
  save: (value: string) => Promise<void>;
}) {
  const initial = value || today();
  const [month, view] = useState(
    () => new Date(+initial.slice(0, 4), +initial.slice(5, 7) - 1, 1),
  );
  const [date, setDate] = useState(
    value ? +value.slice(5, 7) + "." + +value.slice(8, 10) : "",
  );
  const [time, setTime] = useState(value.slice(11));
  const [choosingTime, chooseTime] = useState(false);
  const [hour, minute] = time.split(":");
  const [error, warn] = useState("");
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    form.current?.scrollIntoView({ block: "nearest" });
  }, []);
  const year = month.getFullYear(),
    m = month.getMonth();
  const count = new Date(year, m + 1, 0).getDate();
  const parts = date.trim().match(/^(\d{1,2})[.\/-](\d{1,2})$/);
  const day = parts ? year + "-" + two(+parts[1]) + "-" + two(+parts[2]) : "";
  function move(delta: number) {
    view(new Date(year, m + delta, 1));
    setDate("");
    warn("");
  }
  return (
    <form
      ref={form}
      className="ddl-editor"
      aria-label="设置截止时间"
      onKeyDown={(e) => {
        if (e.key === "Escape" && !disabled) cancel();
      }}
      onSubmit={(e) => {
        e.preventDefault();
        const deadline = day + "T" + time;
        if (!validDeadline(deadline)) return warn("请填写有效的日期和时间");
        void save(deadline);
      }}
    >
      <fieldset disabled={disabled}>
        <div className="ddl-month">
          <button type="button" aria-label="上个月" onClick={() => move(-1)}>
            <ChevronLeft size={18} />
          </button>
          <strong aria-live="polite">
            {year} 年 {m + 1} 月
          </strong>
          <button type="button" aria-label="下个月" onClick={() => move(1)}>
            <ChevronRight size={18} />
          </button>
        </div>
        <div className="ddl-calendar">
          {Array.from("一二三四五六日", (d) => (
            <span key={d}>{d}</span>
          ))}
          {Array.from({ length: count }, (_, i) => {
            const iso = year + "-" + two(m + 1) + "-" + two(i + 1);
            return (
              <button
                type="button"
                key={iso}
                aria-label={iso}
                style={
                  i === 0
                    ? { gridColumnStart: ((month.getDay() + 6) % 7) + 1 }
                    : undefined
                }
                aria-current={iso === today() ? "date" : undefined}
                aria-pressed={iso === day}
                onClick={() => {
                  setDate(m + 1 + "." + (i + 1));
                  warn("");
                }}
              >
                {i + 1}
              </button>
            );
          })}
        </div>
        <div className="ddl-inputs">
          <label>
            日期
            <input
              autoFocus
              placeholder="11.1"
              maxLength={5}
              value={date}
              onChange={(e) => {
                const text = e.target.value;
                setDate(text);
                warn("");
                const n = Number(text.match(/^(\d{1,2})[.\/-]/)?.[1]);
                if (n >= 1 && n <= 12 && n !== m + 1)
                  view(new Date(year, n - 1, 1));
              }}
            />
          </label>
          <div className="ddl-clock">
            <label>
              时间
              <input
                placeholder="19:30"
                value={time}
                maxLength={5}
                onChange={(e) => {
                  setTime(
                    e.target.value.replace("：", ":").replace(/^(\d):/, "0$1:"),
                  );
                  warn("");
                }}
              />
            </label>
            <button
              type="button"
              aria-label="选择时分"
              aria-expanded={choosingTime}
              onClick={() => chooseTime(!choosingTime)}
            >
              <Clock3 size={17} />
            </button>
          </div>
        </div>
        {choosingTime && (
          <div className="ddl-inputs">
            {["小时", "分钟"].map((name, i) => (
              <label key={name}>
                {name}
                <select
                  value={(i ? minute : hour) || ""}
                  onChange={(e) => {
                    setTime(
                      i
                        ? (hour || "00") + ":" + e.target.value
                        : e.target.value + ":" + (minute || "00"),
                    );
                    warn("");
                  }}
                >
                  <option value="" disabled>
                    —
                  </option>
                  {Array.from({ length: i ? 60 : 24 }, (_, n) => (
                    <option key={n}>{two(n)}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        )}
        {error && <small role="alert">{error}</small>}
        <div className="radar-buttons">
          {value && (
            <button type="button" onClick={() => void save("")}>
              清除
            </button>
          )}
          <button type="button" onClick={cancel}>
            取消
          </button>
          <button type="submit" className="primary">
            保存
          </button>
        </div>
      </fieldset>
    </form>
  );
}
