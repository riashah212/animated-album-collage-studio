import { art, type Album } from "./wall";
import { fetchArtwork } from "./exportImages";

export type Bounds = { x: number; y: number; width: number; height: number };
export type MovieOptions = {
  gap: number;
  radius: number;
  color: string;
  aspect: number;
  fit: "fit" | "fill";
  layout: "smart" | "grid";
  motion: boolean;
  perScene: number;
  seconds: number;
  transition: "Dissolve" | "Slide" | "Cut";
  resolution: number;
  volume: number;
};
export const movieDefaults: MovieOptions = {
  gap: 2,
  radius: 0,
  color: "",
  aspect: 0,
  fit: "fill",
  layout: "smart",
  motion: false,
  perScene: 6,
  seconds: 5,
  transition: "Dissolve",
  resolution: 1280,
  volume: 0.65,
};

// Spread the remainder across scenes instead of repeating photos or leaving holes.
export function scenes(items: Album[], size: number) {
  const count = Math.ceil(items.length / size);
  return Array.from({ length: count }, (_, i) =>
    items.slice(
      Math.round((i * items.length) / count),
      Math.round(((i + 1) * items.length) / count),
    ),
  );
}
export function movieSize(ratio: number, limit: number) {
  const even = (value: number) => Math.max(2, 2 * Math.round(value / 2));
  return ratio >= 1
    ? [limit, even(limit / ratio)]
    : [even(limit * ratio), limit];
}
export function timeLabel(seconds: number) {
  const t = Math.floor(seconds);
  return Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0");
}

async function decode(item: Album, signal: AbortSignal) {
  const sources = item.id.startsWith("photo:")
    ? [art(item)]
    : [art(item, 500), art(item, 250)];
  for (const src of sources) {
    signal.throwIfAborted();
    if (!src) continue;
    try {
      return await createImageBitmap(await fetchArtwork(src, signal));
    } catch {
      signal.throwIfAborted();
    }
  }
  return null;
}

// A justified layout uses the aspect ratios of each row to limit cropping.
async function compose(
  items: Album[],
  w: number,
  h: number,
  background: string,
  signal: AbortSignal,
  missing: Set<string>,
  options: MovieOptions,
) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { alpha: false })!;
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, w, h);
  const boxes: Bounds[] = [];
  const images: (ImageBitmap | null)[] = [];
  try {
    for (let i = 0; i < items.length; i += 3) {
      const results = await Promise.allSettled(
        items.slice(i, i + 3).map((a) => decode(a, signal)),
      );
      for (const result of results)
        images.push(result.status === "fulfilled" ? result.value : null);
      signal.throwIfAborted();
    }
    const ratios = images.map((img, i) => {
      if (options.layout === "grid") return 1;
      const r = img ? img.width / img.height : 1;
      return Math.min(
        2,
        Math.max(0.5, (items[i].rotation ?? 0) % 180 ? 1 / r : r),
      );
    });
    const n = items.length;
    const rows = Math.max(
      1,
      Math.min(
        n,
        Math.round(Math.sqrt((ratios.reduce((a, b) => a + b, 0) * h) / w)),
      ),
    );
    const scaleUnit = Math.min(w, h) / 720;
    const gap = Math.round(options.gap * scaleUnit);
    for (let row = 0; row < rows; row++) {
      const start = Math.round((row * n) / rows),
        end = Math.round(((row + 1) * n) / rows);
      const sum = ratios.slice(start, end).reduce((a, b) => a + b, 0);
      const y = Math.round((row * h) / rows),
        height =
          Math.round(((row + 1) * h) / rows) - y - (row + 1 < rows ? gap : 0);
      let x = 0,
        weight = 0;
      for (let i = start; i < end; i++) {
        weight += ratios[i];
        const right = Math.round((w * weight) / sum),
          width = right - x - (i + 1 < end ? gap : 0);
        const image = images[i],
          item = items[i];
        ctx.save();
        ctx.beginPath();
        boxes.push({
          x: x / w,
          y: y / h,
          width: width / w,
          height: height / h,
        });
        ctx.roundRect(x, y, width, height, options.radius * scaleUnit);
        ctx.clip();
        ctx.translate(x + width / 2, y + height / 2);
        if (image) {
          const angle = item.rotation ?? 0;
          ctx.rotate((angle * Math.PI) / 180);
          if (item.mirror) ctx.scale(-1, 1);
          const dw = angle % 180 ? height : width,
            dh = angle % 180 ? width : height;
          const fit = (item.fit ?? options.fit) === "fit";
          const scale = fit
            ? Math.min(dw / image.width, dh / image.height)
            : Math.max(dw / image.width, dh / image.height) * (item.zoom ?? 1);
          const iw = image.width * scale,
            ih = image.height * scale;
          const [px, py] = fit ? [50, 50] : (item.position ?? [50, 50]);
          ctx.drawImage(
            image,
            -dw / 2 + ((dw - iw) * px) / 100,
            -dh / 2 + ((dh - ih) * py) / 100,
            iw,
            ih,
          );
        } else {
          missing.add(item.id);
          ctx.fillStyle = "#fac1d1";
          ctx.font = "16px sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(item.title, 0, 0, width * 0.9);
        }
        ctx.restore();
        x = right;
      }
    }
    return { canvas, boxes };
  } finally {
    for (const image of images) image?.close();
  }
}

// Preview and encoding share a bounded cache of just two flattened scenes.
export function moviePainter(
  canvas: HTMLCanvasElement,
  pages: Album[][],
  options: MovieOptions,
  background: string,
  signal: AbortSignal,
) {
  const ctx = canvas.getContext("2d", { alpha: false })!;
  const { width: w, height: h } = canvas;
  const cache = new Map<number, ReturnType<typeof compose>>();
  const missing = new Set<string>();
  const fade =
    options.transition === "Cut" ? 0 : Math.min(1, options.seconds / 3);
  function load(i: number) {
    if (!cache.has(i))
      cache.set(
        i,
        compose(pages[i], w, h, background, signal, missing, options),
      );
    return cache.get(i)!;
  }
  let request = 0;
  async function draw(time: number, hitTest = false) {
    const ticket = ++request;
    const i = Math.min(pages.length - 1, Math.floor(time / options.seconds));
    const left = (i + 1) * options.seconds - time;
    for (const key of cache.keys())
      if (key !== i && key !== i + 1) cache.delete(key);
    const { canvas: current, boxes } = await load(i);
    if (ticket !== request) return;
    const next =
      i + 1 < pages.length && left < fade ? (await load(i + 1)).canvas : null;
    signal.throwIfAborted();
    if (ticket !== request) return;
    const zoom = options.motion
      ? 1 + 0.055 * Math.min(1, (time - i * options.seconds) / options.seconds)
      : 1;
    let shift = 0;
    function bounds() {
      if (!hitTest || (zoom === 1 && !shift)) return boxes;
      return boxes.map((b) => ({
        x: (b.x - 0.5) * zoom + 0.5 + shift,
        y: (b.y - 0.5) * zoom + 0.5,
        width: b.width * zoom,
        height: b.height * zoom,
      }));
    }
    function paint(offset = 0) {
      shift = offset / w;
      ctx.drawImage(
        current,
        offset - ((zoom - 1) * w) / 2,
        (-(zoom - 1) * h) / 2,
        w * zoom,
        h * zoom,
      );
    }
    if (!next) {
      paint();
      return bounds();
    }
    const t = 1 - left / fade,
      ease = t * t * (3 - 2 * t);
    if (options.transition === "Slide") {
      const offset = Math.round(ease * w);
      paint(-offset);
      ctx.drawImage(next, w - offset, 0);
    } else {
      paint();
      ctx.globalAlpha = ease;
      ctx.drawImage(next, 0, 0);
      ctx.globalAlpha = 1;
    }
    return bounds();
  }
  return { draw, fade, missing };
}
