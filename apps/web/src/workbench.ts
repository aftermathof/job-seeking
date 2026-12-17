import { defaults, type Choice } from "../../models";
type Options = {
  signal?: AbortSignal;
  onText?: (full: string) => void;
  choice?: Choice;
};
export async function ask(
  task: string,
  prompt: string,
  { signal, onText, choice }: Options = {},
) {
  if (!choice) {
    const channel = ["interview", "obsidian-markdown"].includes(task)
      ? "mock"
      : "chat";
    const settings = await (await fetch("/api/settings", { signal })).json();
    choice =
      settings.choices?.[channel] ?? defaults(settings[channel] ?? "agy");
  }
  return stream(
    {
      task,
      ...choice,
      scene: task,
      messages: [{ role: "user", text: prompt }],
    },
    signal,
    onText,
  );
}
export async function stream(
  payload: object,
  signal?: AbortSignal,
  onText?: (full: string) => void,
) {
  const r = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });
  if (!r.ok || !r.body)
    throw Error(
      r.status === 409
        ? "本机已有对话正在生成，请稍后再试。"
        : r.status === 400
          ? "模型、推理强度或输入长度不符合要求。"
          : "本地服务不可用，请稍后再试。",
    );
  const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = "",
    reply = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) throw Error("连接中断，请重试。");
    const lines = (pending + value).split("\n\n");
    pending = lines.pop()!;
    for (const line of lines) {
      if (!line.startsWith("data: ")) continue;
      const event = JSON.parse(line.slice(6));
      if (event.error) throw Error(event.error);
      if (event.done) return reply;
      reply += event.text;
      onText?.(reply);
    }
  }
}
export function navigate(page: number, detail?: object) {
  if (detail && [0, 1].includes(page))
    sessionStorage.setItem(
      page ? "seek:mock" : "seek:resume",
      JSON.stringify(detail),
    );
  window.dispatchEvent(new CustomEvent("seek:go", { detail: page }));
}
