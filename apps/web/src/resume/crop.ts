// Retain all ink, including faint rules and isolated marks near the page edges.
export function verticalCrop(
  data: Uint8ClampedArray,
  width: number,
  height: number,
) {
  function blank(row: number) {
    const end = (row + 1) * width * 4;
    for (let i = row * width * 4; i < end; i += 4) {
      if (data[i + 3] && Math.min(data[i], data[i + 1], data[i + 2]) < 252)
        return false;
    }
    return true;
  }
  let top = 0,
    end = height;
  while (top < end && blank(top)) top++;
  if (top === height) return { y: 0, height };
  while (end > top && blank(end - 1)) end--;
  const margin = Math.min(Math.round(width / 80), top, height - end);
  return { y: top - margin, height: end - top + 2 * margin };
}
