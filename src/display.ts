import { useEffect, useState } from "react";

export type Dimensions = { width: number; height: number };

// Screen dimensions are CSS pixels, not hardware pixels. A scaled Retina
// display should have the same tile density as its logical desktop size.
function readScreen(): Dimensions {
  return {
    width: screen.width || innerWidth,
    height: screen.height || innerHeight,
  };
}
export function useDisplay() {
  const [size, setSize] = useState(readScreen);
  useEffect(() => {
    function update() {
      if (document.hidden) return;
      const next = readScreen();
      setSize((old) =>
        old.width === next.width && old.height === next.height ? old : next,
      );
    }
    // Moving a window between monitors need not trigger a resize.
    const timer = setInterval(update, 1500);
    window.addEventListener("resize", update);
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", update);
    screen.orientation?.addEventListener("change", update);
    return () => {
      clearInterval(timer);
      window.removeEventListener("resize", update);
      window.removeEventListener("focus", update);
      document.removeEventListener("visibilitychange", update);
      screen.orientation?.removeEventListener("change", update);
    };
  }, []);
  return size;
}

// Also serialized into the standalone wallpaper. Balance tile shape against
// physical layout density instead of always selecting the biggest grid.
export function suggestGrid(width: number, height: number) {
  const target = Math.max(150, Math.min(300, Math.sqrt((width * height) / 15)));
  let best = Infinity,
    cols = 1,
    rows = 1;
  for (let x = 1; x <= 12; x++)
    for (let y = 1; y <= 12; y++) {
      const w = width / x,
        h = height / y;
      const shape = Math.abs(Math.log(w / h));
      const density = Math.abs(Math.log(Math.sqrt(w * h) / target));
      const score = shape + 1.1 * density;
      if (score < best) {
        best = score;
        cols = x;
        rows = y;
      }
    }
  return { cols, rows };
}

// Fit a generated mix without cloning entries to fill spare cells.
// Kept self-contained so exported wallpapers can adapt to a larger monitor.
export function fitMix(
  grid: { cols: number; rows: number },
  available: number,
) {
  if (!available || grid.cols * grid.rows <= available) return grid;
  let best = Infinity,
    result = { cols: 1, rows: 1 };
  for (let cols = 1; cols <= grid.cols; cols++)
    for (let rows = 1; rows <= grid.rows; rows++) {
      const count = cols * rows;
      if (count > available) continue;
      const score =
        Math.log(available / count) +
        0.35 * Math.abs(Math.log((cols * grid.rows) / (rows * grid.cols)));
      if (score < best) {
        best = score;
        result = { cols, rows };
      }
    }
  return result;
}
