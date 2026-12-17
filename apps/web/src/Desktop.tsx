import { useEffect, useState, type MouseEvent } from "react";
import { ArrowLeft, ArrowRight, Copy, Minus, RotateCw, Square, X } from "lucide-react";

type NativeWindow = Record<
  "close" | "minimize" | "toggleMaximize" | "startDragging",
  () => Promise<void>
>;
const host = window as Window & {
  pakeConfig?: { hide_window_decorations?: boolean };
  __PAKE_NATIVE__?: {
    window: { getCurrentWindow(): NativeWindow };
    core: { invoke(command: string): Promise<boolean> };
  };
  navigation?: EventTarget & { canGoBack: boolean; canGoForward: boolean };
};
const bridge = host.pakeConfig?.hide_window_decorations
  ? host.__PAKE_NATIVE__
  : undefined;
const frame = bridge?.window.getCurrentWindow();
export const desktop = !!frame;

export function dragHeader(e: MouseEvent<HTMLElement>) {
  if (!frame || e.button !== 0 || (e.target as Element).closest("a,button"))
    return;
  e.preventDefault();
  if (e.detail === 2) void frame.toggleMaximize();
  else void frame.startDragging();
}

export function HistoryButtons() {
  const nav = host.navigation;
  const [, update] = useState(0);
  useEffect(() => {
    const refresh = () => update((n) => n + 1);
    nav?.addEventListener("currententrychange", refresh);
    return () => nav?.removeEventListener("currententrychange", refresh);
  }, [nav]);
  return (
    <div className="frame-history">
      <button
        aria-label="后退"
        title="后退 (Alt + ←)"
        disabled={nav?.canGoBack === false}
        onClick={() => history.back()}
      >
        <ArrowLeft />
      </button>
      <button
        aria-label="前进"
        title="前进 (Alt + →)"
        disabled={nav?.canGoForward === false}
        onClick={() => history.forward()}
      >
        <ArrowRight />
      </button>
      <button
        aria-label="刷新"
        title="刷新当前页面 (Ctrl + R)"
        onClick={() => window.location.reload()}
      >
        <RotateCw />
      </button>
    </div>
  );
}

export function WindowButtons() {
  const [maximized, setMaximized] = useState(false);
  useEffect(() => {
    const sync = () =>
      bridge?.core
        .invoke("plugin:window|is_maximized")
        .then(setMaximized)
        .catch(() =>
          setMaximized(
            window.outerWidth >= screen.availWidth &&
              window.outerHeight >= screen.availHeight,
          ),
        );
    sync();
    window.addEventListener("resize", sync);
    return () => window.removeEventListener("resize", sync);
  }, []);
  const label = maximized ? "还原" : "最大化";
  return (
    <div className="frame-actions">
      <button
        aria-label="最小化"
        title="最小化"
        onClick={() => frame?.minimize()}
      >
        <Minus />
      </button>
      <button
        aria-label={label}
        title={label}
        onClick={() => frame?.toggleMaximize()}
      >
        {maximized ? <Copy /> : <Square />}
      </button>
      <button
        aria-label="关闭窗口"
        title="关闭窗口 (Alt + F4)"
        onClick={() => frame?.close()}
      >
        <X />
      </button>
    </div>
  );
}
