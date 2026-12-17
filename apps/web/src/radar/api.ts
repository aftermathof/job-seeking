import { useEffect, useState, useCallback } from "react";
import type { TrackerData } from "../../../tracking";
export type Data = Pick<TrackerData, "rows">;
export async function request<T = unknown>(
  end = "",
  body?: object,
): Promise<T> {
  const res = await fetch(
    "/api/tracker" + end,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );
  if (!res.ok)
    throw Error(
      (await res.json().catch(() => null))?.error ?? "本地服务暂不可用",
    );
  return res.status === 204 ? (undefined as T) : res.json();
}
export function useData() {
  const [data, set] = useState<Data>(),
    [error, warn] = useState("");
  const refresh = useCallback(
    () =>
      request<Data>()
        .then((d) => {
          set(d);
          warn("");
        })
        .catch((e) => warn(e.message)),
    [],
  );
  useEffect(() => {
    refresh();
    window.addEventListener("seek:refresh", refresh);
    return () => {
      window.removeEventListener("seek:refresh", refresh);
    };
  }, [refresh]);
  return { data, error, refresh };
}
