import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { setTimeout as sleep } from "node:timers/promises";
import path from "node:path";
import { startDriver } from "./driver.ts";
import {
  dir,
  ensure,
  InputError,
  settings,
  key,
  platformURL,
  history,
  reserve,
  log,
  type Job,
  type Platform,
} from "./data.ts";

type Ref = {
  name: string | null;
  value: string | null;
  role: string;
  ref: string;
  visibility: string;
  frame: string;
  actions: string[];
};
type Session = {
  driver: ReturnType<typeof startDriver>;
  pid: number;
  window_id: number;
  platform: Platform;
};
type Item = { job: Job; text: string };
type Plan = { token: string; items: Item[]; image: string; expires: number };
let browser: Session | undefined,
  plan: Plan | undefined,
  active: AbortController | undefined;
let message = "",
  launching = false;
export const status = () => ({
  message,
  busy: !!active,
  ready: browser?.platform || "",
  launching,
  history: history(),
});
export const picture = (image: string) => path.join(dir, image + ".png");
export function cancelPreview() {
  plan = undefined;
}
export function stop() {
  plan = undefined;
  active?.abort();
  if (active) message = "已急停。请手动核对最后一条消息，已发内容无法撤回。";
}
export function close() {
  stop();
  browser?.driver.close();
  browser = undefined;
  if (!active) message = "";
}
async function bind({ driver, pid, window_id }: Session) {
  const b = await driver.call("get_browser_state", { pid, window_id });
  const tabs = b.tabs?.filter((t: { active: boolean }) => t.active);
  ensure(
    b.status === "ok" &&
      b.binding_quality === "exact" &&
      b.mutation_allowed &&
      tabs.length === 1,
    "请核对 CUA 窗口并只保留一个招聘会话。",
  );
  return {
    args: { target_id: b.target_id, tab_id: tabs[0].tab_id },
    title: b.native_title,
    url: tabs[0].url,
  };
}
export async function prepare(platform: Platform) {
  ensure(!active && !launching, "已有任务进行中。");
  close();
  launching = true;
  const driver = startDriver();
  try {
    await driver.init();
    const prep = await driver.call("browser_prepare", {
      allow_launch: true,
      profile: { mode: "isolated_new" },
    });
    const pid = prep.prepared_pid;
    ensure(pid, "CUA 未能打开独立窗口，请检查 Chrome 和 cua-driver。");
    const win = (await driver.call("list_windows", { pid })).windows?.[0];
    ensure(win?.window_id, "未找到 CUA 窗口。");
    const session = { driver, pid, window_id: win.window_id, platform };
    const { args } = await bind(session);
    const url =
      platform === "Boss直聘"
        ? "https://www.zhipin.com/web/geek/chat"
        : "https://www.shixiseng.com/";
    const nav = await driver.call("browser_navigate", { ...args, url });
    ensure(nav.status === "ok", "未能载入招聘页，请检查网络后重试。");
    browser = session;
    message =
      "请在新窗口手动登录，打开首个招聘会话，确保其余会话在列表中可见。";
  } catch (e) {
    driver.close();
    throw e instanceof InputError
      ? e
      : new InputError("无法启动 CUA，请检查本机驱动。");
  } finally {
    launching = false;
  }
}
export function preview(indices: number[], attach: boolean) {
  ensure(!active && !launching, "任务进行中，请稍后再试。");
  const cfg = settings();
  ensure(
    Array.isArray(indices) &&
      indices.length > 0 &&
      indices.every((i) => Number.isInteger(i) && cfg.jobs[i]),
    "请至少选择一个有效岗位。",
  );
  const text = cfg.templates[cfg.selected].text;
  ensure(text && !/待确认|待补充/.test(text), "请先补全并核实话术。");
  const items = indices.map((i) => {
    const job = cfg.jobs[i];
    return {
      job,
      text: text
        .replaceAll("{公司}", () => job.company)
        .replaceAll("{岗位}", () => job.position)
        .replaceAll("{HR}", () => job.recruiter || "招聘老师"),
    };
  });
  ensure(
    new Set(items.map((i) => key(i.job))).size === items.length &&
      items.every((i) => i.job.platform === items[0].job.platform),
    "请在单个平台选择互不重复的岗位。",
  );
  ensure(
    !attach || (cfg.image && existsSync(picture(cfg.image))),
    "请先上传截图。",
  );
  plan = {
    token: randomUUID(),
    items,
    expires: Date.now() + 300000,
    image: attach ? cfg.image : "",
  };
  return plan;
}
const compact = (s: string | null) => s?.replace(/\s/g, "") || "";
const visible = (r: Ref) =>
  r.visibility === "in_viewport" && r.frame === "main";
// Do not use an arbitrary match within the conversation list as identity evidence.
function checkPage(s: any) {
  ensure(
    s.status === "ok" &&
      s.snapshot?.complete &&
      !/登录|验证码|验证身份|安全验证|访问异常|请完成验证|人机验证|频繁|captcha|sign in|password/i.test(
        s.outline,
      ),
    "页面要求登录、验证或无法完整读取，请手动检查。",
  );
}
function isRecipient(label: string, job: Job) {
  const parts = label.split(/[·•｜|,，、\n]/).map(compact);
  return [job.company, job.position, job.recruiter].every(
    (s) => s && parts.includes(compact(s)),
  );
}
export function controls(s: any, job: Job) {
  checkPage(s);
  const content: Ref[] = s.content_refs.filter(visible);
  const heading = content
    .filter((r) => ["banner", "heading"].includes(r.role))
    .map((r) => r.name)
    .join("·");
  ensure(
    isRecipient(heading, job),
    "聊天标题未能核实公司、岗位或招聘人，已暂停。请打开对应会话或在平台手动发送。",
  );
  const refs: Ref[] = s.refs.filter(visible);
  const fields = refs.filter(
    (r) =>
      r.role === "textbox" &&
      r.actions.includes("type") &&
      /输入消息|请输入消息|发送消息|聊天|沟通|打招呼|消息内容|输入内容/.test(
        r.name || "",
      ),
  );
  const sends = refs.filter(
    (r) =>
      r.role === "button" &&
      r.actions.includes("click") &&
      compact(r.name) === "发送",
  );
  const uploads = refs.filter(
    (r) => r.actions.includes("upload") && /图片|截图|照片/.test(r.name || ""),
  );
  ensure(
    fields.length === 1 && sends.length === 1,
    "无法唯一识别消息输入框和发送按钮，请手动检查。",
  );
  return {
    field: fields[0],
    send: sends[0],
    upload: uploads.length === 1 ? uploads[0] : null,
    content,
  };
}
async function foreground(session: Session) {
  const script =
    "Add-Type -Name Win -Namespace Seek -MemberDefinition '[DllImport(\"user32.dll\")] public static extern IntPtr GetForegroundWindow();'; [Seek.Win]::GetForegroundWindow().ToInt64()";
  const out = await promisify(execFile)(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", script],
    { windowsHide: true, timeout: 4500 },
  );
  ensure(
    Number(out.stdout) === session.window_id,
    "CUA 招聘窗口未置前，已停止。",
  );
}
async function deliver(
  session: Session,
  { job, text }: Item,
  image: string,
  signal: AbortSignal,
) {
  const { driver } = session;
  let url = "",
    tabId = "";
  async function check(openThread = false): Promise<
    ReturnType<typeof controls> & {
      args: Awaited<ReturnType<typeof bind>>["args"];
    }
  > {
    signal.throwIfAborted();
    const b = await bind(session);
    ensure(
      (job.platform === "Boss直聘" ? /BOSS直聘/i : /实习僧/).test(b.title),
      "前景窗口标题与招聘平台不符。",
    );
    const link = platformURL(b.url, job.platform);
    ensure(
      !/login|captcha|passport|verify/.test(link.pathname),
      "请在 CUA 窗口手动登录或验证。",
    );
    url ||= b.url;
    tabId ||= b.args.tab_id;
    ensure(
      url === b.url && tabId === b.args.tab_id,
      "聊天窗口发生变化，请重新核对。",
    );
    const s = await driver.call("get_browser_state", {
      ...b.args,
      snapshot_format: "semantic_v2",
    });
    ensure(s.page?.url === url, "会话页面已变化。");
    await foreground(session);
    signal.throwIfAborted();
    checkPage(s);
    if (openThread && /chat|message|conversation|\/im\b/i.test(link.pathname)) {
      const matches = s.refs.filter(
        (r: Ref) =>
          visible(r) &&
          ["listitem", "option", "treeitem"].includes(r.role) &&
          r.actions.includes("click") &&
          isRecipient(r.name || "", job) &&
          !/发送|投递|申请|立即沟通|打招呼/.test(r.name || ""),
      );
      if (matches.length === 1) {
        await driver.call("browser_click", {
          ...b.args,
          ref: matches[0].ref,
          input_route: "trusted",
        });
        await sleep(1000, null, { signal });
        url = "";
        return check();
      }
    }
    const result = controls(s, job);
    return { ...result, args: b.args };
  }
  let state = await check(true);
  ensure(
    !state.field.value && (!image || state.upload),
    "输入框已有草稿，或未找到明确的图片上传入口。",
  );
  ensure(
    !state.content.some((r) => compact(r.name) === compact(text)),
    "会话已存在相同话术，已停止。",
  );
  const id = reserve(job);
  const act = async (name: string, args: object) => {
    signal.throwIfAborted();
    const r = await driver.call(name, { ...state.args, ...args });
    // Type/click may report only delivery. A fresh snapshot must still prove
    // the exact draft and subsequent chat echo before the next step.
    ensure(
      r.status === "ok" ||
        (!r.error &&
          r.delivery &&
          ["confirmed", "unverifiable"].includes(r.effect)),
      "CUA 未确认执行结果，请手动核对，避免重复。",
    );
  };
  await act("browser_type", {
    ref: state.field.ref,
    text,
    mode: "insert_text",
    replace: false,
  });
  state = await check();
  ensure(state.field.value === text, "输入内容与预览不符，已停止。");
  await act("browser_click", { ref: state.send.ref, input_route: "trusted" });
  await sleep(1200, null, { signal });
  state = await check();
  ensure(
    !state.field.value &&
      state.content.some((r) => compact(r.name) === compact(text)),
    "未能核实消息回显，请手动核对。",
  );
  log(id, "文字已发", image ? "截图状态待核对" : "已核对聊天回显");
  if (image) {
    state = await check();
    ensure(state.upload, "未识别到图片上传入口，请手动核对。");
    await act("browser_set_input_files", {
      ref: state.upload.ref,
      files: [picture(image)],
    });
    await sleep(800, null, { signal });
    state = await check();
    if (state.upload?.value?.includes(image + ".png") && !state.field.value) {
      await act("browser_click", {
        ref: state.send.ref,
        input_route: "trusted",
      });
      await sleep(900, null, { signal });
      state = await check();
      ensure(
        !state.upload?.value?.includes(image + ".png"),
        "截图仍在输入框，请手动核对。",
      );
    } else {
      throw new InputError(
        "截图已选择，但平台未提供可核实的发送状态。请手动核对，避免重复。",
      );
    }
    log(id, "文字已发", "已选择截图，送达请在平台核对");
  }
}
export function send(token: string, confirm: boolean) {
  const current = plan,
    session = browser;
  ensure(
    !active &&
      !launching &&
      current &&
      confirm === true &&
      token === current.token &&
      current.expires > Date.now(),
    "请重新预览并确认。",
  );
  ensure(
    session && session.platform === current.items[0].job.platform,
    "请先打开对应平台的 CUA 窗口。",
  );
  ensure(
    current.items.every((i) => i.job.recruiter),
    "请先补全每个岗位的招聘人。",
  );
  plan = undefined;
  const controller = (active = new AbortController());
  const signal = controller.signal;
  void (async () => {
    try {
      for (const [i, item] of current.items.entries()) {
        const seconds = i ? 12 + Math.floor(Math.random() * 6) : 9;
        message =
          i +
          1 +
          "/" +
          current.items.length +
          " · 请在 " +
          seconds +
          " 秒内切到 CUA 窗口的 " +
          item.job.company +
          " · " +
          item.job.position +
          " 会话。";
        await sleep(seconds * 1000, null, { signal });
        message = "正在核对 " + item.job.company + " · " + item.job.position;
        await deliver(session, item, current.image, signal);
      }
      message = "队列结束，请在平台核实送达情况。";
    } catch (e) {
      if (!signal.aborted)
        message =
          e instanceof InputError
            ? e.message
            : "CUA 操作中断，请检查会话及发送记录。";
    } finally {
      active = undefined;
    }
  })();
}
