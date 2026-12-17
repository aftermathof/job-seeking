import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { randomUUID } from "node:crypto";

// A single disposable transport keeps CUA's window, tab and element references
// in the same session. Neither user data nor page snapshots go into the shell.
export function startDriver() {
  const proc = spawn("cua-driver", ["mcp", "--text-only"], {
    windowsHide: true,
    stdio: ["pipe", "pipe", "ignore"],
  });
  const lines = createInterface({ input: proc.stdout });
  const session = "seek-" + randomUUID().slice(0, 12);
  let id = 0;
  const pending = new Map<
    number,
    { resolve: (v: any) => void; reject: (e: Error) => void }
  >();
  function close() {
    for (const p of pending.values())
      p.reject(Error("CUA 会话已关闭，请检查本机 cua-driver。"));
    pending.clear();
    if (!proc.stdin.destroyed) proc.stdin.end();
    const timer = setTimeout(() => {
      if (proc.exitCode === null) proc.kill();
    }, 1800);
    timer.unref();
  }
  proc.once("error", close);
  proc.once("close", close);
  proc.stdin.on("error", close);
  lines.on("line", (line) => {
    try {
      const { id, result, error } = JSON.parse(line),
        p = pending.get(id);
      if (!p) return;
      pending.delete(id);
      if (error) p.reject(Error("CUA 不支持本次操作，请核对工具版本及授权。"));
      else p.resolve(result);
    } catch {
      /* The driver may emit non-protocol diagnostics. */
    }
  });
  function rpc(method: string, params: unknown) {
    const seq = ++id;
    return new Promise<any>((resolve, reject) => {
      if (proc.stdin.destroyed || proc.stdin.writableEnded)
        return reject(Error("需要重新打开 CUA 浏览器。"));
      const timer = setTimeout(() => {
        pending.delete(seq);
        reject(Error("CUA 响应超时，请手工核对平台状态。"));
      }, 25000);
      pending.set(seq, {
        resolve: (r) => {
          clearTimeout(timer);
          resolve(r);
        },
        reject: (e) => {
          clearTimeout(timer);
          reject(e);
        },
      });
      proc.stdin.write(
        JSON.stringify({ jsonrpc: "2.0", id: seq, method, params }) + "\n",
      );
    });
  }
  async function init() {
    await rpc("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "offerlai", version: "1.0" },
    });
    proc.stdin.write(
      JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) +
        "\n",
    );
  }
  async function call(name: string, args: Record<string, unknown> = {}) {
    const r = await rpc("tools/call", {
      name,
      arguments: { ...args, session },
    });
    if (r.structuredContent) return r.structuredContent;
    const s = r.content?.find((b: any) => b.type === "text")?.text;
    try {
      return JSON.parse(s);
    } catch {
      throw Error("未获得 CUA 结构化结果，操作已暂停。");
    }
  }
  return { call, init, close };
}
