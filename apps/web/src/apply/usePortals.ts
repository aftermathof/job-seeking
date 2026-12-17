import { useEffect, useRef, useState } from "react";
import { api, type Portal } from "./common";

// The server owns the list, including local edits. Refresh when another window saves.
export function usePortals() {
  const [list, set] = useState<Portal[]>([]);
  const [error, warn] = useState("");
  const [ready, mark] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => {
    function refresh() {
      pending.current?.abort();
      const { signal } = (pending.current = new AbortController());
      api<Portal[]>("companies", undefined, signal)
        .then((data) => {
          if (signal.aborted) return;
          set(data);
          mark(true);
          warn("");
        })
        .catch((e) => {
          if (!signal.aborted) warn(e.message);
        });
    }
    const channel = new BroadcastChannel("offerlai.portals");
    channel.onmessage = refresh;
    window.addEventListener("focus", refresh);
    refresh();
    return () => {
      pending.current?.abort();
      window.removeEventListener("focus", refresh);
      channel.close();
    };
  }, []);
  async function saveList(
    route: "companies" | "companies/delete",
    body: unknown,
  ) {
    const result = await api<Portal[]>(route, body);
    pending.current?.abort();
    set(result);
    mark(true);
    warn("");
    const channel = new BroadcastChannel("offerlai.portals");
    channel.postMessage("refresh");
    channel.close();
  }
  return { list, error, ready, saveList };
}
