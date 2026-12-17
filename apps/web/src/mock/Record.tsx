import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import Markdown from "react-markdown";
import gfm from "remark-gfm";
import type { Session } from "../../../server/src/mock/types";
import "./record.css";

export function RecordView({
  session,
  close,
  resume,
  blocked,
}: {
  session: Session;
  close: () => void;
  resume: () => void;
  blocked: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const note = (session.note || "").replace(
    /^---\r?\n[\s\S]*?\r?\n---\r?\n/,
    "",
  );
  return createPortal(
    <dialog
      ref={ref}
      aria-label="面试记录"
      className="record-view"
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section>
        <header>
          <span>
            面试记录 <i>Interview</i>
          </span>
          <button
            disabled={blocked}
            onClick={resume}
            title={blocked ? "请先提交当前回答" : undefined}
          >
            {session.review ? "打开复盘" : "继续面试"}
          </button>
          <button onClick={close} aria-label="关闭面试记录">
            <X size={20} />
          </button>
        </header>
        <article tabIndex={0}>
          <Markdown
            remarkPlugins={[gfm]}
            skipHtml
            disallowedElements={["img", "a", "input"]}
            unwrapDisallowed
            components={{
              blockquote({ node, children }) {
                const first = node?.children.find(
                  (n) => n.type === "element" && n.tagName === "p",
                );
                const text =
                  first?.type === "element" ? first.children[0] : undefined;
                const callout =
                  text?.type === "text"
                    ? text.value.match(
                        /^\[!(summary|warning)\]\s*([^\n]*)\n([\s\S]*)/,
                      )
                    : null;
                return callout ? (
                  <blockquote className={callout[1]}>
                    <strong>{callout[2]}</strong>
                    <p>{callout[3]}</p>
                  </blockquote>
                ) : (
                  <blockquote>{children}</blockquote>
                );
              },
              p({ children }) {
                return (
                  <p>
                    {typeof children === "string"
                      ? children.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
                      : children}
                  </p>
                );
              },
              table({ children }) {
                return (
                  <div className="record-table">
                    <table>{children}</table>
                  </div>
                );
              },
            }}
          >
            {note}
          </Markdown>
        </article>
      </section>
    </dialog>,
    document.body,
  );
}
