import { useEffect, useRef } from "react";
import { verticalCrop } from "./crop";
import { diffLines } from "diff";
import {
  getDocument,
  GlobalWorkerOptions,
  TextLayer,
  type RenderTask,
  type PDFDocumentProxy,
} from "pdfjs-dist";
import worker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
GlobalWorkerOptions.workerSrc = worker;
export type Pdf = PDFDocumentProxy;
export async function loadPDF(data: Uint8Array | string) {
  const params = typeof data === "string" ? { url: data } : { data };
  return getDocument({ ...params, disableAutoFetch: true, disableStream: true })
    .promise;
}
export async function extract(pdf: Pdf) {
  const pages: string[] = [];
  for (let no = 1; no <= pdf.numPages; no++) {
    const page = await pdf.getPage(no);
    const { items } = await page.getTextContent();
    let line = "",
      y = 0;
    for (const item of items) {
      if (!("str" in item)) continue;
      if (
        Math.abs(y - item.transform[5]) > Math.max(3, item.height * 0.65) &&
        line &&
        !line.endsWith("\n")
      )
        line += "\n";
      y = item.transform[5];
      line += item.str + (item.hasEOL ? "\n" : "");
    }
    pages.push(line.trim());
  }
  return pages.join("\n\n");
}
async function render(
  pdf: Pdf,
  no: number,
  canvas: HTMLCanvasElement,
  pixels: number,
) {
  const page = await pdf.getPage(no);
  const { width, height } = page.getViewport({ scale: 1 });
  const scale = Math.min(pixels / width, 4096 / height);
  const viewport = page.getViewport({ scale });
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  await page.render({ canvas, viewport }).promise;
}
export async function firstImage(pdf: Pdf) {
  const canvas = document.createElement("canvas");
  await render(pdf, 1, canvas, 1900);
  const { width, height } = canvas;
  const context = canvas.getContext("2d")!;
  const pixels = context.getImageData(0, 0, width, height);
  const crop = verticalCrop(pixels.data, width, height);
  if (crop.height < height) {
    canvas.height = crop.height;
    context.putImageData(pixels, 0, -crop.y);
  }
  return canvas.toDataURL("image/png");
}
type Change = { before: string; after: string };
// TeX commands, line breaks and ligatures don't necessarily exist in the PDF.
// Annotate only unique text matches, leaving the exported canvas untouched.
function normalized(text: string) {
  return text.normalize("NFKC").replace(/[^\p{L}\p{N}]/gu, "");
}
async function marks(pdf: Pdf, no: number, change: Change) {
  const page = await pdf.getPage(no);
  const viewport = page.getViewport({ scale: 1 });
  const { items } = await page.getTextContent();
  let plain = "";
  const runs = items.flatMap((item) => {
    if (!("str" in item)) return [];
    const start = plain.length;
    plain += normalized(item.str);
    return start === plain.length ? [] : [{ start, end: plain.length, item }];
  });
  const parts = diffLines(change.before, change.after, { timeout: 80 }) ?? [];
  const elements: HTMLSpanElement[] = [];
  for (const [index, part] of parts.entries()) {
    if (!part.removed) continue;
    const next = parts[index + 1];
    const replacement = next?.added ? next.value.trim() : "删除";
    for (const line of part.value.split("\n")) {
      const key = normalized(
        line.replace(/\\[a-zA-Z]+\*?(?:\[[^\]]*\])?/g, ""),
      );
      if (key.length < 3) continue;
      const from = plain.indexOf(key);
      if (from < 0 || plain.lastIndexOf(key) !== from) continue;
      const to = from + key.length;
      for (const { start, end, item } of runs) {
        if (start >= to || end <= from) continue;
        const [x, y] = viewport.convertToViewportPoint(
          item.transform[4],
          item.transform[5],
        );
        const unit = item.width / (end - start);
        const mark = document.createElement("span");
        mark.className = "rs-annotation";
        mark.title = line.trim() + "\n→ " + replacement;
        mark.style.left =
          (100 * (x + unit * Math.max(0, from - start))) / viewport.width + "%";
        mark.style.top =
          (100 * (y - item.height * 0.85)) / viewport.height + "%";
        mark.style.width =
          (100 * unit * (Math.min(to, end) - Math.max(from, start))) /
            viewport.width +
          "%";
        mark.style.height = (100 * item.height * 1.12) / viewport.height + "%";
        elements.push(mark);
      }
    }
  }
  return elements;
}
export function Page({
  pdf,
  no,
  zoom,
  change,
  locate,
}: {
  pdf: Pdf;
  no: number;
  zoom: number;
  change?: Change;
  locate?: (page: number, x: number, y: number, text: string) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const overlay = useRef<HTMLDivElement>(null);
  const words = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const container = words.current!;
    let live = true,
      layer: TextLayer | undefined,
      observer: ResizeObserver | undefined;
    container.replaceChildren();
    void pdf
      .getPage(no)
      .then(async (page) => {
        if (!live) return;
        const viewport = page.getViewport({ scale: 1 });
        container.dataset.width = String(viewport.width);
        container.dataset.height = String(viewport.height);
        layer = new TextLayer({
          container,
          viewport,
          textContentSource: page.streamTextContent(),
        });
        container.style.width = "100%";
        container.style.height = "100%";
        const resize = () =>
          container.style.setProperty(
            "--total-scale-factor",
            String(container.getBoundingClientRect().width / viewport.width),
          );
        resize();
        observer = new ResizeObserver(resize);
        observer.observe(container);
        await layer.render();
      })
      .catch(() => {
        if (live) container.replaceChildren();
      });
    return () => {
      live = false;
      observer?.disconnect();
      layer?.cancel();
    };
  }, [pdf, no]);
  useEffect(() => {
    let live = true;
    overlay.current?.replaceChildren();
    if (change)
      void marks(pdf, no, change)
        .then((elements) => {
          if (live) overlay.current?.replaceChildren(...elements);
        })
        .catch(() => {
          /* Source diff remains available for non-text PDFs. */
        });
    return () => {
      live = false;
    };
  }, [pdf, no, change]);
  useEffect(() => {
    let live = true;
    const slot = host.current!;
    let task: RenderTask | undefined,
      frame = 0,
      width = 0;
    let resolution: MediaQueryList | undefined;
    const observer = new ResizeObserver(([entry]) => {
      schedule(entry.devicePixelContentBoxSize?.[0]?.inlineSize);
    });
    function watchDensity() {
      resolution?.removeEventListener("change", watchDensity);
      resolution = matchMedia(
        "(resolution: " + window.devicePixelRatio + "dppx)",
      );
      resolution.addEventListener("change", watchDensity);
      schedule();
    }
    function schedule(pixels?: number) {
      if (!live) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const target = Math.round(
          pixels ||
            slot.getBoundingClientRect().width * window.devicePixelRatio,
        );
        if (!target || target === width) return;
        width = target;
        task?.cancel();
        void draw(target);
      });
    }
    async function draw(target: number) {
      try {
        const page = await pdf.getPage(no);
        if (!live || width !== target) return;
        const unit = page.getViewport({ scale: 1 });
        // Match physical screen pixels. Bound memory on large or high-DPI displays.
        const scale = Math.min(
          target / unit.width,
          Math.sqrt(16000000 / (unit.width * unit.height)),
          8192 / Math.max(unit.width, unit.height),
        );
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement("canvas");
        canvas.setAttribute("aria-label", "简历预览，第 " + no + " 页");
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        task = page.render({ canvas, viewport });
        await task.promise;
        if (live && width === target) slot.replaceChildren(canvas);
      } catch (error) {
        if (
          live &&
          width === target &&
          (error as Error).name !== "RenderingCancelledException"
        )
          slot.textContent = "预览失败，请下载 PDF 查看。";
      }
    }
    watchDensity();
    try {
      observer.observe(slot, { box: "device-pixel-content-box" });
    } catch {
      observer.observe(slot);
    }
    return () => {
      live = false;
      cancelAnimationFrame(frame);
      resolution?.removeEventListener("change", watchDensity);
      observer.disconnect();
      task?.cancel();
    };
  }, [pdf, no]);
  return (
    <div className="rs-paper" style={{ width: zoom + "%" }}>
      <div ref={host} />
      <div
        ref={words}
        className="rs-text"
        onMouseDown={(e) => {
          if (locate && (e.ctrlKey || e.metaKey)) e.preventDefault();
        }}
        onClick={(e) => {
          if (!locate || (!e.ctrlKey && !e.metaKey)) return;
          const el = (e.target as Element).closest("span");
          if (!el) return;
          const box = e.currentTarget.getBoundingClientRect();
          const { width, height } = e.currentTarget.dataset;
          locate(
            no,
            ((e.clientX - box.left) * Number(width)) / box.width,
            ((e.clientY - box.top) * Number(height)) / box.height,
            el.textContent || "",
          );
        }}
      />
      <div ref={overlay} aria-hidden="true" />
    </div>
  );
}
