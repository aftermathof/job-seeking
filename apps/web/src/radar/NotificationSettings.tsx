import { useEffect, useState } from "react";
import { request } from "./api";

type Settings = {
  enabled: boolean;
  channel: "webhook" | "cli";
  webhook: string;
  cli: string;
};

export function NotificationSettings({ close }: { close: () => void }) {
  const [settings, set] = useState<Settings>();
  const [target, change] = useState("");
  const [busy, lock] = useState(false);
  const [error, warn] = useState("");
  const [saved, confirm] = useState(false);
  useEffect(() => {
    request<Settings>("/notifications")
      .then(set)
      .catch((e) => warn(e.message));
  }, []);
  if (!settings)
    return error ? (
      <p role="alert">{error}</p>
    ) : (
      <p role="status">正在读取飞书设置…</p>
    );
  const { channel, enabled } = settings;
  const webhook = channel === "webhook";
  const hint = settings[channel];
  return (
    <form
      className="radar-form"
      aria-label="飞书机器人设置"
      onChange={() => {
        confirm(false);
        warn("");
      }}
      onSubmit={async (e) => {
        e.preventDefault();
        lock(true);
        try {
          set(
            await request<Settings>("/notifications", {
              channel,
              enabled,
              target,
            }),
          );
          change("");
          confirm(true);
        } catch (e) {
          warn((e as Error).message);
        } finally {
          lock(false);
        }
      }}
    >
      <div className="radar-inline">
        <label className="radar-check">
          <input
            type="checkbox"
            disabled={busy}
            checked={enabled}
            onChange={(e) => set({ ...settings, enabled: e.target.checked })}
          />
          开启飞书通知
        </label>
        <small>
          仅推送新增投递和阶段变更，跳过「待确认」，不补发历史记录。
        </small>
      </div>
      <div className="radar-fields">
        <label>
          通知方式
          <select
            disabled={busy}
            value={channel}
            onChange={(e) => {
              set({
                ...settings,
                channel: e.target.value as Settings["channel"],
              });
              change("");
            }}
          >
            <option value="webhook">自定义机器人 Webhook</option>
            <option value="cli">应用机器人 lark-cli（需本机授权）</option>
          </select>
        </label>
        <label>
          {webhook ? "Webhook 地址" : "飞书群 ID"}
          {hint && " · 当前 " + hint}
          <input
            type="password"
            autoComplete="new-password"
            maxLength={512}
            disabled={busy}
            value={target}
            onChange={(e) => change(e.target.value)}
            placeholder={
              hint
                ? "留空保留当前配置，粘贴新值可更换"
                : webhook
                  ? "https://open.feishu.cn/open-apis/bot/v2/hook/…"
                  : "oc_…"
            }
          />
        </label>
      </div>
      <div className="radar-buttons">
        {error && <small role="alert">{error}</small>}
        {saved && (
          <small role="status">
            已保存，飞书通知已{enabled ? "开启" : "关闭"}
          </small>
        )}
        <button type="button" disabled={busy} onClick={close}>
          收起
        </button>
        <button className="primary" disabled={busy}>
          {busy ? "保存中…" : "保存设置"}
        </button>
      </div>
    </form>
  );
}
