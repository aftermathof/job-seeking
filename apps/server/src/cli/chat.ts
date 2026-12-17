import { modelArgs } from "./models.ts";
import type { Choice } from "../../../models.ts";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

export async function runCli(
  choice: Choice,
  prompt: string,
  cwd: string,
  signal?: AbortSignal,
  onText?: (text: string) => void,
) {
  signal?.throwIfAborted();
  return new Promise<string>((resolve, reject) => {
    let output = "";
    const { engine } = choice;
    const agy = engine === "agy";
    const args = agy
      ? [
          ...modelArgs(choice),
          "--mode",
          "plan",
          "--sandbox",
          "--disable-slash-commands",
          "--output-format",
          "stream-json",
          "--input-format",
          "stream-json",
          "--print-timeout",
          "120s",
        ]
      : [
          "exec",
          "--ignore-user-config",
          "--ephemeral",
          ...modelArgs(choice),
          "--skip-git-repo-check",
          "-s",
          "read-only",
          "--json",
          "-",
        ];
    const env = { ...process.env };
    for (const key of Object.keys(env))
      if (/^(MAIL_163_|FEISHU_|LARK_)/i.test(key)) delete env[key];
    const child = spawn(engine, args, {
      env,
      cwd,
      windowsHide: true,
      stdio: ["pipe", "pipe", "ignore"],
    });
    let received = false,
      failed = false;
    const timer = setTimeout(() => {
      failed = true;
      child.kill();
    }, 130000);
    const abort = () => {
      if (child.exitCode === null) child.kill();
    };
    signal?.addEventListener("abort", abort, { once: true });
    child.stdin.on("error", () => {
      failed = true;
    });
    child.on("error", () => {
      failed = true;
    });
    createInterface({ input: child.stdout }).on("line", (line) => {
      try {
        const e = JSON.parse(line);
        let text = "";
        if (agy) {
          if (
            e.event === "step_update" &&
            e.step_update.step_type === "agent_response"
          )
            text = e.step_update.text_delta;
          if (e.event === "result") {
            if (e.result.status !== "SUCCESS") failed = true;
            else if (!received) text = e.result.response;
          }
        } else {
          if (e.type === "item.completed" && e.item.type === "agent_message")
            text = e.item.text;
          if (e.type === "turn.failed") failed = true;
        }
        if (typeof text === "string" && text) {
          received = true;
          output += text;
          onText?.(text);
        }
      } catch {
        /* Ignore non-protocol diagnostics. */
      }
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      if (failed || code !== 0 || !received)
        reject(
          new Error(engine + " 未完成回复，请检查本机登录与网络或切换引擎。"),
        );
      else resolve(output);
    });
    child.stdin.end(
      agy
        ? JSON.stringify({
            event: "user",
            message: { role: "user", content: prompt },
          }) + "\n"
        : prompt,
    );
  });
}
