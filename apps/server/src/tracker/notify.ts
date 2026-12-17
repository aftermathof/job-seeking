import { readFileSync, existsSync } from "node:fs";
import { parseEnv } from "node:util";
import { execFile } from "node:child_process";
import path from "node:path";
import { root, db, readState } from "./store.ts";
const file = path.join(root, ".env.local");
function env() {
  return existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : {};
}
const allowed =
  /^https:\/\/open\.feishu\.cn\/open-apis\/bot\/v2\/hook\/[a-z0-9-]+$/i;
async function deliver(message: string) {
  const e = env();
  if (process.env.NODE_ENV === "test") throw Error("测试禁发");
  if (readState("channel") === "cli") {
    if (!/^oc_[\w-]+$/.test(e.LARK_CHAT_ID ?? "")) throw Error();
    await new Promise<void>((resolve, reject) =>
      execFile(
        "lark-cli",
        [
          "im",
          "+messages-send",
          "--as",
          "bot",
          "--chat-id",
          e.LARK_CHAT_ID!,
          "--text",
          message,
        ],
        { windowsHide: true, timeout: 15000 },
        (err) => (err ? reject(err) : resolve()),
      ),
    );
  } else {
    if (!allowed.test(e.FEISHU_WEBHOOK_URL ?? "")) throw Error();
    const r = await fetch(e.FEISHU_WEBHOOK_URL!, {
      method: "POST",
      redirect: "error",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ msg_type: "text", content: { text: message } }),
      signal: AbortSignal.timeout(12000),
    });
    const data = (await r.json()) as { code?: number; StatusCode?: number };
    if (!r.ok || (data.code ?? data.StatusCode) !== 0) throw Error();
  }
}
// Claim only the notification created by this save. Never replay the backlog on a manual edit.
export async function sendQueued(id: string, send = deliver) {
  if (readState("notify") !== "on") return false;
  const row = db.prepare("UPDATE notify_logs SET status='sending' WHERE id=? AND status='queued' RETURNING message").get(id);
  if (!row) return false;
  let status = "sent";
  try {
    await send(String(row.message));
  } catch {
    status = "failed";
  }
  db.prepare("UPDATE notify_logs SET status=? WHERE id=?").run(status, id);
  return status === "sent";
}
