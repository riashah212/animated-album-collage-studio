export function gifExport(
  ctx: CanvasRenderingContext2D,
  images: Map<string, HTMLImageElement>,
  signal: AbortSignal,
  background: string,
) {
  const worker = new Worker(new URL("./gif.worker.ts", import.meta.url), {
    type: "module",
  });
  const { width: w, height: h } = ctx.canvas;
  const small = document.createElement("canvas");
  small.width = 128;
  small.height = 128;
  const thumb = small.getContext("2d")!;
  thumb.drawImage(ctx.canvas, 0, 0, 128, 96);
  const n = Math.ceil(Math.sqrt(images.size));
  let i = 0;
  for (const image of images.values()) {
    thumb.drawImage(
      image,
      ((i % n) * 128) / n,
      96 + (Math.floor(i / n) * 32) / n,
      128 / n,
      32 / n,
    );
    i++;
  }
  thumb.fillStyle = background;
  thumb.fillRect(0, 126, 128, 2);
  const sample = thumb.getImageData(0, 0, 128, 128).data;
  let pending: Promise<Uint8Array | undefined> = Promise.resolve(undefined);
  return {
    async add(index: number, last: boolean) {
      await pending;
      signal.throwIfAborted();
      const pixels = ctx.getImageData(0, 0, w, h).data;
      pending = new Promise((resolve, reject) => {
        worker.onmessage = (e) => resolve(e.data);
        worker.onerror = () => reject(Error("GIF encoding failed."));
        worker.postMessage(
          {
            pixels,
            sample: index === 0 ? sample : undefined,
            w,
            h,
            index,
            last,
          },
          [pixels.buffer],
        );
      });
      // Delay surfacing worker errors until the next frame or finalization.
      pending.catch(() => {});
    },
    async finish() {
      const data = await pending;
      if (!data) throw Error("GIF not ready");
      return new Blob([data as Uint8Array<ArrayBuffer>], { type: "image/gif" });
    },
    close() {
      worker.terminate();
    },
  };
}
