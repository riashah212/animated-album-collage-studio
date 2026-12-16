import {
  AudioBufferSource,
  BufferTarget,
  StreamTarget,
  CanvasSource,
  Output,
  WebMOutputFormat,
  canEncodeAudio,
  canEncodeVideo,
} from "mediabunny";
import { moviePainter, movieSize, type MovieOptions } from "./scenes";
import type { Album } from "./wall";

async function soundtrack(file: File) {
  try {
    const context = new OfflineAudioContext(2, 1, 48000);
    return await context.decodeAudioData(await file.arrayBuffer());
  } catch {
    throw Error(
      "Could not decode this soundtrack. Try a different MP3 or WAV file.",
    );
  }
}

export async function exportMovie(
  pages: Album[][],
  options: MovieOptions,
  ratio: number,
  background: string,
  file: File | undefined,
  signal: AbortSignal,
  report: (progress: string) => void,
  disk?: FileSystemWritableFileStream,
) {
  const [width, height] = movieSize(ratio, options.resolution);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const duration = pages.length * options.seconds;
  const bitrate = width * height > 1000000 ? 5000000 : 2500000;
  if (
    !(await canEncodeVideo("vp8", { width, height, bitrate })) ||
    (file &&
      !(await canEncodeAudio("opus", {
        sampleRate: 48000,
        numberOfChannels: 2,
      })))
  )
    throw Error(
      "Video mode needs WebCodecs with VP8 and Opus. Try Chrome or Edge on localhost or HTTPS.",
    );
  const music = file ? await soundtrack(file) : null;
  signal.throwIfAborted();
  // Only the caller commits the chosen file after successful finalization.
  // Cancelling a muxer can also close its stream, so keep the handles separate.
  const target = disk
    ? new StreamTarget(
        new WritableStream({
          write: (chunk) => disk.write(chunk),
        }),
        { chunked: true, chunkSize: 4 * 1024 * 1024 },
      )
    : new BufferTarget();
  const output = new Output({ target, format: new WebMOutputFormat() });
  const video = new CanvasSource(canvas, {
    codec: "vp8",
    bitrate,
    latencyMode: "realtime",
  });
  const audio = music
    ? new AudioBufferSource({ codec: "opus", bitrate: 128000 })
    : null;
  output.addVideoTrack(video);
  if (audio) output.addAudioTrack(audio);
  const painter = moviePainter(canvas, pages, options, background, signal);
  const rate = 48000;
  let sample = 0;
  async function addAudio(end: number) {
    if (!music || !audio) return;
    while (sample < Math.round(end * rate)) {
      signal.throwIfAborted();
      const length = Math.min(rate, Math.round(end * rate) - sample);
      const chunk = new AudioBuffer({
        length,
        numberOfChannels: 2,
        sampleRate: rate,
      });
      for (let channel = 0; channel < 2; channel++) {
        const original = music.getChannelData(channel % music.numberOfChannels),
          dest = chunk.getChannelData(channel);
        for (let j = 0; j < length; j++) {
          const k = sample + j;
          dest[j] =
            original[k % original.length] *
            options.volume *
            Math.min(1, (duration * rate - k) / rate, k / (rate * 0.1));
        }
      }
      await audio.add(chunk);
      sample += length;
    }
  }
  try {
    await output.start();
    for (let i = 0; i < pages.length; i++) {
      signal.throwIfAborted();
      report("Rendering scene " + (i + 1) + " of " + pages.length + "…");
      const start = i * options.seconds,
        end = start + options.seconds;
      const frames = options.motion
        ? options.seconds * 24
        : i + 1 < pages.length
          ? Math.round(painter.fade * 24)
          : 0;
      // A single timed sample holds the still. Only the transition needs 24 fps.
      const hold = options.seconds - frames / 24;
      if (hold > 0) {
        await painter.draw(start);
        await video.add(start, hold, { keyFrame: true });
        await addAudio(start + hold);
      }
      for (let j = 0; j < frames; j++) {
        signal.throwIfAborted();
        const t = end - (frames - j) / 24;
        await painter.draw(t);
        await video.add(t, 1 / 24, { keyFrame: j === 0 && hold === 0 });
        if (j % 24 === 23) await addAudio(t + 1 / 24);
      }
      await addAudio(end);
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    signal.throwIfAborted();
    report("Finishing video…");
    await output.finalize();
    return {
      blob:
        target instanceof BufferTarget
          ? new Blob([target.buffer!], { type: "video/webm" })
          : null,
      missing: painter.missing.size,
    };
  } finally {
    if (output.state === "started") await output.cancel();
  }
}
