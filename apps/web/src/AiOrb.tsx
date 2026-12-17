import { useRef, useState, type CSSProperties } from "react";

const key = "offerlai.orbBottomY";
function readPosition() {
  try {
    const value = Number.parseFloat(localStorage.getItem(key) ?? "");
    if (value >= 0 && value <= 100) return value;
  } catch {
    /* Storage can be disabled. */
  }
}

export function AiOrb({ onOpen }: { onOpen: () => void }) {
  const [position, setPosition] = useState(readPosition);
  const drag = useRef<{
    id: number;
    start: number;
    center: number;
    previous?: number;
  } | null>(null);
  const moved = useRef(false);

  function place(button: HTMLButtonElement, center: number, persist = false) {
    const height = button.parentElement!.clientHeight;
    if (!height) return;
    const inset = button.offsetHeight / 2 + 10;
    const y = Math.max(inset, Math.min(height - inset, center));
    const next = (100 * y) / height;
    setPosition(next);
    if (!persist) return;
    try {
      localStorage.setItem(key, String(next));
    } catch {
      /* Keep the current position in memory. */
    }
  }

  return (
    <button
      title="上下拖动调整位置，点击打开 AI 助手（Ctrl+/）"
      className="ai-orb"
      aria-label="打开 AI 助手"
      aria-description="可上下拖动，或用上下方向键移动"
      aria-keyshortcuts="Control+/ ArrowUp ArrowDown"
      style={
        {
          "--orb-y": position === undefined ? undefined : position + "%",
        } as CSSProperties
      }
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return;
        moved.current = false;
        drag.current = {
          id: e.pointerId,
          start: e.clientY,
          center: e.currentTarget.offsetTop,
          previous: position,
        };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d || d.id !== e.pointerId) return;
        const delta = e.clientY - d.start;
        if (!moved.current && Math.abs(delta) < 5) return;
        moved.current = true;
        place(e.currentTarget, d.center + delta);
      }}
      onPointerUp={(e) => {
        if (drag.current?.id !== e.pointerId) return;
        if (moved.current)
          place(
            e.currentTarget,
            drag.current.center + e.clientY - drag.current.start,
            true,
          );
        drag.current = null;
      }}
      onLostPointerCapture={(e) => {
        if (drag.current?.id !== e.pointerId) return;
        setPosition(drag.current.previous);
        drag.current = null;
      }}
      onKeyDown={(e) => {
        if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
        e.preventDefault();
        place(
          e.currentTarget,
          e.currentTarget.offsetTop + (e.key === "ArrowUp" ? -20 : 20),
          true,
        );
      }}
      onClick={(e) => {
        if (!moved.current || e.detail === 0) onOpen();
      }}
    >
      <span>AI</span>
    </button>
  );
}
