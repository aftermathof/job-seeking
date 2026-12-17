// Scale wave phase, never the render frame rate or navigation speed.
export const oceanTime = (ms: number) => (ms / 1000) * 0.42;

// A shared long swell in normalized screen coordinates. Positive y points down.
export function swell(x: number, y: number, t: number) {
  return (
    Math.sin(8 * x + 15 * y - 1.52 * t) +
    0.52 * Math.sin(17 * x + 29 * y - 2.19 * t)
  );
}
