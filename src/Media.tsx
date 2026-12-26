import { useRef, useState } from "react";
import { FileDown } from "lucide-react";
import type { Album, Settings } from "./wall";
import type { Dimensions } from "./display";

export function Media({
  albums,
  settings,
  target,
}: {
  albums: Album[];
  settings: Settings;
  target: Dimensions;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [format, choose] = useState("PNG"),
    [seconds, duration] = useState(6),
    [status, report] = useState(""),
    [busy, working] = useState(false);
  const animated = format === "GIF" || format === "Video";
  const controller = useRef<AbortController | null>(null);
  async function save() {
    const active = new AbortController();
    controller.current = active;
    working(true);
    report("Preparing images…");
    try {
      const { render } = await import("./render");
      const { blob, ext, missing } = await render(
        albums,
        settings,
        target,
        format,
        seconds,
        report,
        active.signal,
      );
      if (active.signal.aborted) return;
      const a = document.createElement("a");
      a.download = "animated-album-collage-studio." + ext;
      a.href = URL.createObjectURL(blob);
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      report(
        missing
          ? missing + " unavailable images were replaced with titles."
          : "Download ready.",
      );
    } catch (e) {
      report(
        active.signal.aborted
          ? "Cancelled."
          : e instanceof Error
            ? e.message
            : "Export failed.",
      );
    } finally {
      working(false);
    }
  }
  return (
    <>
      <button
        aria-describedby="media-description"
        title="Download a still image, video or animated GIF"
        disabled={!albums.length}
        onClick={() => {
          report("");
          ref.current?.showModal();
        }}
      >
        <FileDown />
        <span>
          Export media
          <small id="media-description" aria-hidden="true">
            Image, GIF or video
          </small>
        </span>
      </button>
      <dialog ref={ref} onCancel={() => controller.current?.abort()}>
        <h2>Export media</h2>
        <p>
          Still images use the starting layout. Animation recordings start from
          the beginning. For a slideshow with music, use Video mode.
        </p>
        <div className="studio-tools">
          {["PNG", "JPG", "Video", "GIF"].map((f) => (
            <button
              key={f}
              disabled={busy}
              title={"Choose " + f}
              aria-pressed={format === f}
              onClick={() => {
                if (f === "GIF") duration(Math.min(12, seconds));
                choose(f);
                report("");
              }}
            >
              {f}
            </button>
          ))}
        </div>
        {animated && (
          <label>
            Duration · {seconds} seconds
            <input
              aria-label="Recording seconds"
              disabled={busy}
              type="range"
              min="1"
              max={format === "GIF" ? 12 : 30}
              value={seconds}
              onChange={(e) => duration(e.target.valueAsNumber)}
            />
          </label>
        )}
        <p>
          {format === "GIF"
            ? "Looping GIF · up to 640 px · 8 fps"
            : format === "Video"
              ? "WebM or MP4, depending on browser · up to 1920 px"
              : "Target display size · up to 4096 px"}
        </p>
        {status && (
          <p role="status">
            {busy && <span className="spinner" aria-hidden="true" />}
            {status}
          </p>
        )}
        <div className="actions">
          <button
            title="Close or cancel export"
            onClick={() => {
              controller.current?.abort();
              ref.current?.close();
            }}
          >
            {busy ? "Cancel" : "Close"}
          </button>
          <button
            className="export"
            disabled={busy}
            title="Render and download this format"
            onClick={save}
          >
            Download {format}
          </button>
        </div>
      </dialog>
    </>
  );
}
