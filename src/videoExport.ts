import {
  BufferTarget,
  CanvasSource,
  Output,
  WebMOutputFormat,
  canEncodeVideo,
} from "mediabunny";
export async function videoExport(canvas: HTMLCanvasElement) {
  const config = {
    width: canvas.width,
    height: canvas.height,
    bitrate: 6000000,
  };
  if (!(await canEncodeVideo("vp8", config))) return;
  const target = new BufferTarget();
  const output = new Output({ target, format: new WebMOutputFormat() });
  const source = new CanvasSource(canvas, {
    codec: "vp8",
    bitrate: config.bitrate,
    latencyMode: "realtime",
  });
  output.addVideoTrack(source, { frameRate: 24 });
  await output.start();
  return {
    add: (index: number) => source.add(index / 24, 1 / 24),
    async finish() {
      await output.finalize();
      return new Blob([target.buffer!], { type: "video/webm" });
    },
    close() {
      if (output.state === "started") void output.cancel();
    },
  };
}
