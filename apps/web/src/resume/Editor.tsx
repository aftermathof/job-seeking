import { useEffect, useRef, forwardRef, useImperativeHandle } from "react";
import { EditorView, basicSetup } from "codemirror";
import { EditorState } from "@codemirror/state";
import { StreamLanguage } from "@codemirror/language";
import { stex } from "@codemirror/legacy-modes/mode/stex";
import { keymap } from "@codemirror/view";
import { indentWithTab } from "@codemirror/commands";
export type Span = { from: number; to: number };
export type EditorHandle = {
  focus: () => void;
  jump: (line: number) => void;
  replace: (span: Span, text: string) => void;
};
type Props = {
  value: string;
  change: (text: string) => void;
  select: (range: Span) => void;
};
export const Editor = forwardRef<EditorHandle, Props>(
  function Source(props, ref) {
    const box = useRef<HTMLDivElement>(null);
    const callbacks = useRef(props);
    callbacks.current = props;
    const view = useRef<EditorView | null>(null);
    useImperativeHandle(
      ref,
      () => ({
        focus() {
          view.current?.focus();
        },
        jump(no) {
          const editor = view.current;
          if (!editor) return;
          const line = editor.state.doc.line(
            Math.min(Math.max(1, no), editor.state.doc.lines),
          );
          editor.dispatch({
            selection: { anchor: line.from, head: line.to },
            effects: EditorView.scrollIntoView(line.from, { y: "center" }),
          });
          editor.focus();
        },
        replace({ from, to }, text) {
          const editor = view.current;
          if (!editor) return;
          editor.dispatch({
            changes: { from, to, insert: text },
            selection:
              from === 0 && to === editor.state.doc.length
                ? { anchor: 0 }
                : { anchor: from, head: from + text.length },
            scrollIntoView: true,
          });
          editor.focus();
        },
      }),
      [],
    );
    useEffect(() => {
      const state = EditorState.create({
        doc: callbacks.current.value,
        extensions: [
          basicSetup,
          keymap.of([indentWithTab]),
          StreamLanguage.define(stex),
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({
            "aria-label": "LaTeX 简历源码",
            spellcheck: "false",
          }),
          EditorView.updateListener.of((update) => {
            const { from, to } = update.state.selection.main;
            if (update.docChanged)
              callbacks.current.change(update.state.doc.toString());
            if (update.selectionSet || update.docChanged)
              callbacks.current.select({ from, to });
          }),
        ],
      });
      const editor = new EditorView({ state, parent: box.current! });
      view.current = editor;
      return () => editor.destroy();
    }, []);
    return <div ref={box} className="rs-code" />;
  },
);
