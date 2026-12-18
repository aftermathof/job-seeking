import {
  readFileSync,
  existsSync,
  writeFileSync,
  renameSync,
  unlinkSync,
} from "node:fs";
import { randomUUID } from "node:crypto";
import { parseEnv } from "node:util";
import { execFile } from "node:child_process";
import path from "node:path";
import { root, db, readState, writeState, transaction } from "./store.ts";
const file = path.join(root, ".env.local");
function env() {
  return existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : {};
}
const channels = {
  webhook: {
    key: "FEISHU_WEBHOOK_URL",
    valid:
      /^https:\/\/open\.feishu\.cn\/open-apis\/bot\/v2\/hook\/[a-z0-9-]+$/i,
  },
  cli: { key: "LARK_CHAT_ID", valid: /^oc_[\w-]+$/ },
};

export function notificationSettings() {
  const values = env();
  function hint({ key, valid }: typeof channels.webhook) {
    const value = values[key] ?? "";
    return valid.test(value) ? "••••" + value.slice(-4) : "";
  }
  return {
    enabled: readState("notify") === "on",
    channel: readState("channel") === "cli" ? "cli" : "webhook",
    webhook: hint(channels.webhook),
    cli: hint(channels.cli),
  };
}

export function configureNotifications({
  enabled,
  channel,
  target,
}: Record<string, unknown>) {
  if (
    typeof enabled !== "boolean" ||
    (channel !== "cli" && channel !== "webhook") ||
    typeof target !== "string" ||
    target.length > 512
  )
    return "通知设置无效";
  const { key, valid } = channels[channel];
  const value = target.trim();
  if ((enabled || value) && !valid.test(value || env()[key] || ""))
    return channel === "cli"
      ? "请输入以 oc_ 开头的群 ID"
      : "请输入完整的飞书机器人 Webhook 地址";
  transaction(() => {
    writeState("notify", enabled ? "on" : "off");
    writeState("channel", channel);
    if (!value) return;
    const source = existsSync(file) ? readFileSync(file, "utf8") : "";
    const line = key + "=" + value;
    const pattern = new RegExp(
      "^[ \\t]*(?:export[ \\t]+)?" + key + "[ \\t]*=.*$",
      "gm",
    );
    const next = pattern.test(source)
      ? source.replace(pattern, line)
      : source + (source ? "\n" : "") + line + "\n";
    const parsed = parseEnv(next);
    if (
      parsed[key] !== value ||
      Object.entries(parseEnv(source)).some(
        ([k, v]) => k !== key && parsed[k] !== v,
      )
    )
      throw Error("无法更新配置");
    const temp = path.join(root, "workspace", randomUUID() + ".tmp");
    writeFileSync(temp, next, { flag: "wx", mode: 0o600 });
    try {
      renameSync(temp, file);
    } catch (error) {
      unlinkSync(temp);
      throw error;
    }
  });
}
async function deliver(message: string) {
  const e = env();
  if (process.env.NODE_ENV === "test") throw Error("测试禁发");
  if (readState("channel") === "cli") {
    if (!channels.cli.valid.test(e.LARK_CHAT_ID ?? "")) throw Error();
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
    if (!channels.webhook.valid.test(e.FEISHU_WEBHOOK_URL ?? "")) throw Error();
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
  const row = db
    .prepare(
      "UPDATE notify_logs SET status='sending' WHERE id=? AND status='queued' RETURNING message",
    )
    .get(id);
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
