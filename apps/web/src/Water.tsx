import { useEffect, useRef } from "react";
import { oceanRenderer } from "./oceanRenderer";
import { oceanTime, swell } from "./swell";
const image = new Image();
image.src = "/sea.webp";
export function Water() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!,
      reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0,
      renderer: ReturnType<typeof oceanRenderer> | undefined;
    let last = 0;
    function draw(ms: number) {
      if (!reduced.matches) frame = requestAnimationFrame(draw);
      if (ms && ms - last < 1000 / 64) return;
      last = ms;
      renderer?.paint(oceanTime(ms));
    }
    function sync() {
      cancelAnimationFrame(frame);
      if (
        document.hidden ||
        !image.naturalWidth ||
        !canvas.clientHeight ||
        !canvas.clientWidth
      )
        return;
      const scale = Math.min(
        devicePixelRatio,
        1750 / canvas.clientWidth,
        1000 / canvas.clientHeight,
      );
      canvas.width = canvas.clientWidth * scale;
      canvas.height = canvas.clientHeight * scale;
      renderer ??= oceanRenderer(canvas, image);
      last = 0;
      draw(reduced.matches ? 0 : performance.now());
    }
    function lost(event: Event) {
      event.preventDefault();
      cancelAnimationFrame(frame);
    }
    function restore() {
      renderer?.dispose();
      renderer = undefined;
      sync();
    }
    const ro = new ResizeObserver(sync);
    ro.observe(canvas);
    image.addEventListener("load", sync);
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", restore);
    reduced.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    sync();
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      renderer?.dispose();
      image.removeEventListener("load", sync);
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", restore);
      reduced.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  return <canvas aria-hidden ref={ref} className="crests" />;
}

// The badge and its waterline move separately. A translucent band below
// the crest lets the submerged part show through the actual sea behind it.
export function FloatLine() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!,
      box = canvas.parentElement!,
      badge = box.querySelector("a")!,
      sea = box.parentElement!;
    const c = canvas.getContext("2d")!,
      reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0,
      x = 0,
      y = 0,
      last = 0;
    function draw(ms: number) {
      if (!reduced.matches) frame = requestAnimationFrame(draw);
      if (ms && ms - last < 30) return;
      last = ms;
      const t = oceanTime(ms),
        phase = t * 3.2 + x * 17 + y * 11;
      const wave = swell(x, y, t);
      box.style.translate =
        Math.sin(phase * 0.5) * 3 + "px " + -wave * 5 + "px";
      badge.style.transform =
        "rotate(" + (wave * 4 + Math.cos(phase) * 2) + "deg)";
      c.clearRect(0, 0, 256, 160);
      c.save();
      c.translate(128, 87 + wave * 4);
      for (let i = 0; i < 3; i++) {
        const age = (t * 0.65 + i / 3 + x) % 1;
        c.strokeStyle = "rgba(214,252,255," + 0.72 * (1 - age) + ")";
        c.lineWidth = 2.4 * (1 - age) + 0.5;
        for (let j = 0; j < 7; j++) {
          const a = j * 0.91 + 0.08 * Math.sin(phase + j);
          c.beginPath();
          c.ellipse(
            0,
            0,
            51 + age * 66,
            9 + age * 22,
            -0.05,
            a,
            a + 0.34 + 0.18 * Math.sin(phase + i + j),
          );
          c.stroke();
        }
      }
      const edge = (v: number) =>
        4 * Math.sin(v * 0.077 + phase) +
        2 * Math.cos(0.17 * v - phase) +
        0.8 * Math.sin(0.44 * v + phase);
      c.beginPath();
      for (let v = -47; v <= 47; v++) c.lineTo(v, edge(v));
      c.quadraticCurveTo(0, 56, -47, edge(-47));
      const g = c.createLinearGradient(0, -4, 0, 28);
      g.addColorStop(0, "#003451b8");
      g.addColorStop(0.38, "#16aecf84");
      g.addColorStop(1, "#10689400");
      c.fillStyle = g;
      c.fill();
      for (let i = 0; i < 80; i++) {
        const v = 111 * (((i * 0.618 + t * 0.06) % 1) - 0.5);
        c.fillStyle =
          "rgba(234,255,255," + (0.56 + 0.4 * Math.sin(i + phase)) + ")";
        c.beginPath();
        c.ellipse(
          v,
          edge(v) + Math.sin(i * 721) * 2.4,
          2.6,
          1.35,
          0,
          0,
          Math.PI * 2,
        );
        c.fill();
      }
      c.restore();
    }
    function sync() {
      cancelAnimationFrame(frame);
      if (document.hidden || !box.offsetWidth) return;
      x = box.offsetLeft / sea.clientWidth;
      y = box.offsetTop / sea.clientHeight;
      last = 0;
      draw(reduced.matches ? 0 : performance.now());
    }
    const ro = new ResizeObserver(sync);
    ro.observe(box);
    ro.observe(sea);
    reduced.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    sync();
    return () => {
      ro.disconnect();
      cancelAnimationFrame(frame);
      reduced.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  return <canvas aria-hidden ref={ref} width={256} height={160} />;
}
