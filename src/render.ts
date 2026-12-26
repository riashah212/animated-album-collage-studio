import { ExportClock } from "./exportClock";
import { fetchArtwork } from "./exportImages";
import { gifExport } from "./gifExport";
import type { videoExport } from "./videoExport";
import { mount, prepare, type Album, type Settings } from "./wall";
import type { Dimensions } from "./display";

// Draw the actual runtime's animated tile bounds, including temporary drift
// and crossfade layers, rather than maintaining a second animation scheduler.
function draw(
  ctx: CanvasRenderingContext2D,
  wall: HTMLElement,
  items: ReturnType<typeof prepare>[],
  s: Settings,
  images: Map<string, HTMLImageElement>,
) {
  const base = wall.getBoundingClientRect(),
    w = base.width,
    h = base.height;
  ctx.fillStyle = s.background ?? "#24191a";
  ctx.fillRect(0, 0, w, h);
  function tile(node: HTMLElement) {
    const b = node.getBoundingClientRect(),
      x = b.left - base.left,
      y = b.top - base.top;
    if (!b.width || !b.height) return;
    const item = items[Number(node.dataset.album)];
    if (!item) return;
    ctx.save();
    ctx.globalAlpha *= Number(getComputedStyle(node).opacity);
    ctx.beginPath();
    ctx.roundRect(x, y, b.width, b.height, s.radius ?? 0);
    ctx.clip();
    ctx.translate(x + b.width / 2, y + b.height / 2);
    ctx.scale(
      b.width / (node.offsetWidth || 1),
      b.height / (node.offsetHeight || 1),
    );
    const img = images.get(item.id);
    const angle = item.rotation ?? 0;
    const sideways = angle % 180 !== 0;
    const width = sideways ? node.offsetHeight : node.offsetWidth,
      height = sideways ? node.offsetWidth : node.offsetHeight;
    if (img?.naturalWidth) {
      ctx.rotate((angle * Math.PI) / 180);
      ctx.scale(item.mirror ? -1 : 1, 1);
      const fit = (item.fit ?? s.sizing) === "fit";
      const sx = width / img.naturalWidth,
        sy = height / img.naturalHeight;
      const cover = Math.max(sx, sy);
      if (fit) {
        ctx.save();
        ctx.filter = "blur(10px) brightness(67%)";
        const bw = img.naturalWidth * cover * 1.2,
          bh = img.naturalHeight * cover * 1.2;
        ctx.drawImage(img, -bw / 2, -bh / 2, bw, bh);
        ctx.restore();
      }
      const scale = fit ? Math.min(sx, sy) : cover * (item.zoom ?? 1);
      const iw = img.naturalWidth * scale,
        ih = img.naturalHeight * scale;
      const [px, py] = fit ? [50, 50] : (item.position ?? [50, 50]);
      ctx.drawImage(
        img,
        -width / 2 + ((width - iw) * px) / 100,
        -height / 2 + ((height - ih) * py) / 100,
        iw,
        ih,
      );
    } else {
      ctx.fillStyle = "#4b303b";
      ctx.fillRect(-width / 2, -height / 2, width, height);
      ctx.fillStyle = "#fff";
      ctx.font = "italic 16px Georgia";
      ctx.textAlign = "center";
      ctx.fillText(item.title, 0, 0, width * 0.9);
    }
    ctx.restore();
    const overlay = node.querySelector<HTMLElement>(":scope > div[data-album]");
    if (overlay) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y, b.width, b.height, s.radius ?? 0);
      ctx.clip();
      tile(overlay);
      ctx.restore();
    }
  }
  wall.querySelectorAll<HTMLElement>(":scope > div[data-album]").forEach(tile);
}
export async function render(
  albums: Album[],
  s: Settings,
  target: Dimensions,
  format: string,
  seconds: number,
  report: (s: string) => void,
  signal: AbortSignal,
) {
  const gif = format === "GIF",
    video = format === "Video";
  const scale = Math.min(
    1,
    (gif ? 640 : video ? 1920 : 4096) / Math.max(target.width, target.height),
  );
  const canvas = document.createElement("canvas");
  const dimension = (px: number) =>
    video
      ? Math.max(2, Math.round((px * scale) / 2) * 2)
      : Math.max(1, Math.round(px * scale));
  const w = (canvas.width = dimension(target.width)),
    h = (canvas.height = dimension(target.height));
  const ctx = canvas.getContext("2d", { willReadFrequently: gif })!;
  const wall = document.createElement("div");
  wall.className = "wall";
  wall.style.cssText =
    "position:fixed;top:0;left:-10000px;pointer-events:none;width:" +
    w +
    "px;height:" +
    h +
    "px";
  const items = albums.map(prepare),
    urls: string[] = [];
  let stop: (() => void) | undefined,
    stream: MediaStream | undefined,
    recorder: MediaRecorder | undefined;
  let missing = 0,
    next = 0,
    done = 0;
  const images = new Map<string, HTMLImageElement>();
  let fastVideo: Awaited<ReturnType<typeof videoExport>>,
    gifWriter: ReturnType<typeof gifExport> | undefined;
  try {
    const fastVideoReady =
      video && typeof VideoEncoder !== "undefined"
        ? import("./videoExport")
            .then((m) => m.videoExport(canvas))
            .then((writer) => {
              if (signal.aborted) writer?.close();
              return writer;
            })
            .catch(() => undefined)
        : undefined;
    const clock = new ExportClock();
    document.body.append(wall);
    // Mount layout without starting network requests for hidden or duplicate tiles.
    const layout = items.map((item) => ({ ...item, src: "" }));
    const animated =
      (video || gif) && s.effect !== "Still" && albums.length > 1;
    const clocked = gif || !!fastVideoReady;
    stop = mount(wall, layout, s, true, undefined, clocked ? clock : undefined);
    const visible = new Set(
      Array.from(wall.querySelectorAll<HTMLElement>("[data-slot]"), (tile) =>
        Number(tile.dataset.album),
      ),
    );
    const assets = animated ? items : items.filter((_, i) => visible.has(i));
    await Promise.all(
      Array.from({ length: 8 }, async () => {
        while (next < assets.length && !signal.aborted) {
          const item = assets[next++];
          const sources = !item.id.startsWith("photo:")
            ? [500, 250].map((size) =>
                item.src.replace(/front-\d+$/, "front-" + size),
              )
            : [item.src];
          for (const src of sources) {
            try {
              const img = new Image();
              if (!item.id.startsWith("photo:")) {
                const url = URL.createObjectURL(
                  await fetchArtwork(src, signal),
                );
                urls.push(url);
                img.src = url;
              } else img.src = src;
              await img.decode();
              images.set(item.id, img);
              break;
            } catch {
              signal.throwIfAborted();
            }
          }
          if (!images.has(item.id)) missing++;
          report("Preparing images " + ++done + " / " + assets.length + "…");
        }
      }),
    );
    fastVideo = await fastVideoReady;
    signal.throwIfAborted();
    if (video && clocked && !fastVideo) {
      // A browser can expose WebCodecs but lack the requested codec.
      stop?.();
      stop = mount(wall, layout, s, true);
    }
    const frame = () => draw(ctx, wall, items, s, images);
    frame();
    if (!gif && !video) {
      const ext = format.toLowerCase();
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(Error("Unable to encode image"))),
          "image/" + (ext === "jpg" ? "jpeg" : "png"),
          0.95,
        ),
      );
      return { blob, ext, missing };
    }
    if (gif)
      gifWriter = gifExport(ctx, images, signal, s.background ?? "#24191a");
    const parts: Blob[] = [];
    let recording: Promise<Blob> | undefined;
    if (video && !fastVideo) {
      if (!window.MediaRecorder || !canvas.captureStream)
        throw Error(
          "Video recording isn’t supported by this browser. Try GIF.",
        );
      const mimeType = [
        "video/webm;codecs=vp8",
        "video/webm",
        "video/mp4",
      ].find((t) => MediaRecorder.isTypeSupported(t));
      if (!mimeType) throw Error("No supported video format. Try GIF.");
      stream = canvas.captureStream(24);
      const recordingDevice = (recorder = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: 6000000,
      }));
      recording = new Promise((resolve, reject) => {
        recordingDevice.ondataavailable = (e) => parts.push(e.data);
        recordingDevice.onstop = () =>
          resolve(new Blob(parts, { type: mimeType }));
        recordingDevice.onerror = () =>
          reject(Error("Video recording failed."));
      });
      recorder.start();
    }
    wall.dataset.paused = "false";
    wall.dispatchEvent(new Event("playback"));
    const fps = gif ? 8 : 24,
      start = performance.now();
    for (let i = 0; i < seconds * fps; i++) {
      signal.throwIfAborted();
      if (gifWriter || fastVideo) await clock.seek((i * 1000) / fps);
      frame();
      if (gifWriter) await gifWriter.add(i, i === seconds * fps - 1);
      if (fastVideo) await fastVideo.add(i);
      if (i % 3 === 0)
        report(
          "Rendering " + Math.round(((i + 1) * 100) / (seconds * fps)) + "%",
        );
      if (recorder)
        await new Promise((r) =>
          setTimeout(
            r,
            Math.max(0, start + ((i + 1) * 1000) / fps - performance.now()),
          ),
        );
      else if (i % 12 === 11) await new Promise((r) => setTimeout(r, 0));
    }
    if (gifWriter)
      return { blob: await gifWriter.finish(), ext: "gif", missing };
    if (fastVideo)
      return { blob: await fastVideo.finish(), ext: "webm", missing };
    recorder!.stop();
    const blob = await recording!;
    return { blob, ext: blob.type.includes("mp4") ? "mp4" : "webm", missing };
  } finally {
    gifWriter?.close();
    fastVideo?.close();
    if (recorder?.state === "recording") recorder.stop();
    stream?.getTracks().forEach((t) => t.stop());
    stop?.();
    wall.remove();
    urls.forEach((url) => URL.revokeObjectURL(url));
  }
}
