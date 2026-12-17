import { useData } from "./radar/api";
import { stages } from "../../tracking";
import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  X,
} from "lucide-react";
import { Island } from "./Art";
import { Voyage } from "./Voyage";
import { groups, type Portal } from "./apply/common";
import { usePortals } from "./apply/usePortals";
import { Water, FloatLine } from "./Water";

export const names = [
  "简历工坊",
  "模拟面试",
  "投递发射台",
  "进度雷达",
  "Offer 看板",
];
type Company = Portal & { progress?: string };
function Mark({ company }: { company: Company }) {
  return company.icon !== null ? (
    <img src={"/brands/" + company.icon + ".png?v=2"} alt="" />
  ) : (
    <b>{company.mark}</b>
  );
}
function Link({
  company: c,
  full = false,
}: {
  company: Company;
  full?: boolean;
}) {
  return (
    <a
      href={"https://" + c.site}
      target="_blank"
      rel="noreferrer"
      aria-label={c.name + "官网"}
      title={
        c.name +
        " · " +
        (c.progress || c.site)
      }
    >
      <Mark company={c} />
      {full && (
        <>
          <span>{c.name}</span>
          <ArrowUpRight size={15} />
        </>
      )}
    </a>
  );
}

export function Sea({
  go,
  leaving,
}: {
  go: (i: number) => void;
  leaving: number;
}) {
  const [group, setGroup] = useState(0),
    [all, expand] = useState(false),
    [query, search] = useState("");
  const { list: companies, ready, error } = usePortals();
  const { data } = useData();
  const offers = data?.rows.filter((r) => r.outcome?.endsWith("O")).length ?? 0;
  const matches = companies
    .map((c) => ({
      ...c,
      progress: data?.rows
        .filter((r) => r.company === c.name)
        .map((r) => r.position + " " + stages[r.stage])
        .join(" / "),
    }))
    .filter((c) =>
      query.trim()
        ? (c.name + c.site + c.mark)
            .toLowerCase()
            .replaceAll("·", "")
            .includes(query.toLowerCase().replaceAll(" ", "").trim())
        : (all && group === -1) ||
          c.group === group,
    );
  function select(i: number) {
    setGroup(i);
    search("");
  }
  return (
    <div className={"homepage" + (all ? " browsing" : "")}>
      <div className="sea">
        <Water />
        <div className="headline">
          <h1>
            Offer <span>海</span>
          </h1>
          <div>
            OFFERLAI <i /> 求职工作台
          </div>
        </div>
        <Voyage />
        {names.map((n, i) => (
          <button
            className={"island i" + i + (leaving === i ? " split" : "")}
            key={n}
            onClick={() => go(i)}
          >
            <div className="art">
              <Island i={i} />
              {leaving === i && <Island i={i} />}
            </div>
            <strong>
              {n}
              {i === 4 && offers > 0 && (
                <span className="isle-total">{offers}</span>
              )}
              <ArrowUpRight size={15} />
            </strong>
          </button>
        ))}
        {matches.slice(0, 4).map((c, i) => (
          <div key={c.id} className={"buoy b" + i}>
            <Link company={c} />
            <FloatLine />
          </div>
        ))}
      </div>
      <div className="fleet">
        <div className="fleetbar">
          <div className="picker">
            <button
              aria-label="上一赛道"
              onClick={() => select(group <= 0 ? groups.length - 1 : group - 1)}
            >
              <ChevronLeft size={16} />
            </button>
            <button onClick={() => select((group + 1) % groups.length)}>
              {groups[group] ?? "全部赛道"}
            </button>
            <button
              aria-label="下一赛道"
              onClick={() => select((group + 1) % groups.length)}
            >
              <ChevronRight size={16} />
            </button>
          </div>
          {!all ? (
            <div className="marks" key={group}>
              {matches.map((c) => (
                <Link key={c.id} company={c} />
              ))}
            </div>
          ) : (
            <input
              autoFocus
              value={query}
              placeholder="搜索全部企业"
              aria-label="搜索全部企业"
              onChange={(e) => search(e.target.value)}
            />
          )}
          <button
            className="directory"
            aria-expanded={all}
            onClick={() => {
              search("");
              setGroup(all ? Math.max(0, group) : -1);
              expand(!all);
            }}
          >
            {all ? (
              <>
                返回海面
                <X size={16} />
              </>
            ) : (
              <>
                {error ? "企业加载失败" : "全部企业"} <span>{ready ? companies.length : "…"}</span>
                <ArrowRight size={16} />
              </>
            )}
          </button>
        </div>
        {all && (
          <div className="catalog">
            <div className="filters">
              <button
                aria-pressed={!query && group === -1}
                onClick={() => select(-1)}
              >
                全部
              </button>
              {groups.map((s, i) => (
                <button
                  key={i}
                  aria-pressed={!query && i === group}
                  onClick={() => select(i)}
                >
                  {s}
                </button>
              ))}
            </div>
            <div className="list">
              {matches.map((c) => (
                <Link full key={c.id} company={c} />
              ))}
              {!matches.length && <p>未找到匹配企业</p>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
