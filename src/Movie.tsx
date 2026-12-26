import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  type Bounds,
  moviePainter,
  movieSize,
  scenes,
  timeLabel,
  type MovieOptions,
} from "./scenes";
import { MovieEditor, MovieStyle } from "./MovieEditor";
import {
  openMovie,
  snapshot,
  type MovieDraft,
  type MovieEdit,
} from "./movieDraft";
import type { Album } from "./wall";
import { importPhotos, isPhoto } from "./photos";

const picker = (
  window as Window & {
    showSaveFilePicker?: (options: {
      suggestedName: string;
    }) => Promise<FileSystemFileHandle>;
  }
).showSaveFilePicker;
const filename = "animated-album-collage-studio-movie.webm";

export function Movie({
  albums,
  ratio: baseRatio,
  background: baseBackground,
  saved,
  onDraft,
  close,
  add,
}: {
  albums: Album[];
  ratio: number;
  background: string;
  saved?: MovieDraft;
  onDraft: (movie?: MovieDraft) => void;
  close: (movie?: MovieDraft) => void;
  add: (items: Album[]) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    audio = useRef<HTMLAudioElement>(null);
  const [doc, setDoc] = useState(() => openMovie(albums, saved));
  const initial = useRef(doc);
  const initialLibrary = useRef(albums);
  // Persist in-progress edits independently of the wallpaper history. Viewing
  // the movie alone must not create an undo step or invalidate redo.
  const draft = useMemo(
    () =>
      doc === initial.current && albums === initialLibrary.current
        ? undefined
        : snapshot(doc, albums),
    [doc, albums],
  );
  // Publish edits before a reload can interrupt the parent’s save.
  useLayoutEffect(() => onDraft(draft), [draft, onDraft]);
  const { timeline, options, source } = doc;
  // Soundtrack adjustments must not invalidate decoded scene images.
  const visual = useMemo(
    () => ({ ...options, volume: 0 }),
    [
      options.aspect,
      options.color,
      options.fit,
      options.gap,
      options.layout,
      options.motion,
      options.perScene,
      options.radius,
      options.resolution,
      options.seconds,
      options.transition,
    ],
  );
  const past = useRef<MovieEdit[]>([]),
    future = useRef<MovieEdit[]>([]);
  const [boxes, locate] = useState<Bounds[]>([]);
  const ratio = options.aspect || baseRatio,
    background = options.color || baseBackground;
  const [direct, saveDirect] = useState(false);
  const [track, music] = useState<File>();
  const [playing, play] = useState(false),
    [position, seek] = useState(0);
  const [status, report] = useState(""),
    [busy, work] = useState<"import" | "export" | null>(null);
  const active = useRef<AbortController | null>(null);

  const pictures = useMemo(() => timeline.filter(isPhoto), [timeline]);
  const items = source === "photos" ? pictures : timeline;
  const pages = useMemo(
    () => scenes(items, options.perScene),
    [items, options.perScene],
  );
  const total = pages.length * options.seconds;
  const [width, height] = movieSize(ratio, Math.min(options.resolution, 800));
  const clock = useRef(0);
  const painter = useRef<ReturnType<typeof moviePainter> | null>(null);
  function move(t: number) {
    clock.current = t;
    seek(t);
  }
  const page = Math.max(
    0,
    Math.min(pages.length - 1, Math.floor(position / options.seconds)),
  );
  function go(index: number) {
    play(false);
    move(index * options.seconds);
  }
  function restore(next: MovieEdit, index = page) {
    play(false);
    report("");
    setDoc(next);
    const count =
      next.source === "photos"
        ? next.timeline.filter(isPhoto).length
        : next.timeline.length;
    move(
      Math.max(
        0,
        Math.min(index, Math.ceil(count / next.options.perScene) - 1),
      ) * next.options.seconds,
    );
  }
  const activeSlider = useRef<{ input: Element; time: number } | null>(null);
  function commit(next: MovieEdit, index = page, audioOnly = false) {
    const input = document.activeElement;
    const slider = input?.matches('input[type="range"],input[type="color"]');
    const now = performance.now();
    if (
      !slider ||
      !activeSlider.current ||
      activeSlider.current.input !== input ||
      now - activeSlider.current.time > 500
    )
      past.current.push(doc);
    activeSlider.current = slider && input ? { input, time: now } : null;
    if (past.current.length > 60) past.current.shift();
    future.current = [];
    if (audioOnly) setDoc(next);
    else restore(next, index);
  }
  function travel(from: MovieEdit[], to: MovieEdit[]) {
    activeSlider.current = null;
    const next = from.pop();
    if (!next) return;
    to.push(doc);
    restore(next);
  }
  const undo = () => travel(past.current, future.current),
    redo = () => travel(future.current, past.current);
  function change(next: Partial<MovieOptions>) {
    commit(
      { ...doc, options: { ...options, ...next } },
      next.perScene ? 0 : page,
    );
  }
  function update(images: Album[], focus: number) {
    const ids = new Set(albums.map((a) => a.id));
    const fresh = images.filter((a) => !ids.has(a.id));
    if (fresh.length) add(fresh);
    const filtered = source === "photos";
    const mixed = filtered && images.some((a) => !isPhoto(a));
    // Keep filtered-out album slots in place when editing the photo track.
    let cursor = 0;
    const next = filtered
      ? timeline
          .flatMap((a) =>
            !isPhoto(a)
              ? [a]
              : cursor < images.length
                ? [images[cursor++]]
                : [],
          )
          .concat(images.slice(cursor))
      : images;
    const groups = scenes(mixed ? next : images, options.perScene);
    if (mixed) focus = next.indexOf(images[focus]);
    let seen = 0;
    const index = groups.findIndex((g) => (seen += g.length) > focus);
    commit(
      { ...doc, timeline: next, source: mixed ? "all" : source },
      index < 0 ? groups.length - 1 : index,
    );
  }
  function exit() {
    if (busy === "import") return;
    active.current?.abort();
    close(draft);
  }
  useEffect(() => {
    dialog.current?.showModal();
    function hide() {
      if (document.hidden) play(false);
    }
    document.addEventListener("visibilitychange", hide);
    return () => {
      active.current?.abort();
      document.removeEventListener("visibilitychange", hide);
    };
  }, []);
  useEffect(() => {
    if (!track || !audio.current) return;
    const url = URL.createObjectURL(track);
    audio.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [track]);
  useEffect(() => {
    if (audio.current) audio.current.volume = options.volume;
  }, [options.volume, track]);
  useEffect(() => {
    locate([]);
    if (!canvas.current || !pages.length || busy) return;
    const controller = new AbortController();
    painter.current = moviePainter(
      canvas.current,
      pages,
      visual,
      background,
      controller.signal,
    );
    return () => {
      controller.abort();
      painter.current = null;
    };
  }, [pages, visual, background, width, height, busy]);
  useEffect(() => {
    if (!painter.current || busy) return;
    const scene = painter.current;
    let cancelled = false,
      timer = 0,
      last = -1;
    const start = performance.now() - clock.current * 1000;
    const player = audio.current;
    if (playing && player) {
      if (player.duration) player.currentTime = clock.current % player.duration;
      void player.play().catch(() => {
        if (!cancelled)
          report("Could not play this track. Choose another audio file.");
      });
    }
    async function tick() {
      const t = playing
        ? Math.min(total, (performance.now() - start) / 1000)
        : clock.current;
      const index = Math.min(pages.length - 1, Math.floor(t / options.seconds));
      const left = (index + 1) * options.seconds - t;
      if (index !== last || left <= scene.fade || options.motion) {
        try {
          const rects = await scene.draw(t, !playing);
          if (!playing && !cancelled && rects) locate(rects);
        } catch {
          if (!cancelled) {
            play(false);
            report("Could not preview this scene. Try another size.");
          }
          return;
        }
        if (cancelled) return;
        last = index;
      }
      if (playing) {
        move(t);
        if (t >= total) {
          play(false);
          return;
        }
        timer = window.setTimeout(
          () => void tick(),
          options.motion || left <= scene.fade
            ? 40
            : Math.min(200, Math.max(1, (left - scene.fade) * 1000)),
        );
      }
    }
    if (playing) void tick();
    else timer = window.setTimeout(() => void tick(), 45);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      player?.pause();
    };
  }, [
    playing,
    playing ? null : position,
    pages,
    visual,
    total,
    background,
    width,
    height,
    busy,
  ]);
  async function importFiles(files: File[], at?: number) {
    if (busy) return;
    if (!files.length) return;
    play(false);
    work("import");
    report("Importing " + files.length + " images…");
    try {
      const photos = await importPhotos(files);
      if (at !== undefined && items.length) {
        const next = items.slice();
        next.splice(at, 0, ...photos);
        update(next, at);
      } else {
        add(photos);
        commit(
          {
            ...doc,
            timeline: [...timeline, ...photos],
            source: !pictures.length ? "photos" : source,
          },
          0,
        );
      }
      report(
        photos.length +
          " added. " +
          (photos.length < files.length
            ? files.length - photos.length + " unreadable files skipped."
            : ""),
      );
    } catch {
      report(
        "Could not import photos. Check file types and available storage.",
      );
    } finally {
      work(null);
    }
  }
  async function save() {
    const controller = new AbortController();
    active.current = controller;
    play(false);
    work("export");
    report("Preparing video…");
    let disk: FileSystemWritableFileStream | undefined;
    try {
      if (direct && picker) {
        const handle = await picker.call(window, { suggestedName: filename });
        controller.signal.throwIfAborted();
        disk = await handle.createWritable();
      }
      const { exportMovie } = await import("./movieExport");
      const { blob, missing } = await exportMovie(
        pages,
        options,
        ratio,
        background,
        track,
        controller.signal,
        report,
        disk,
      );
      controller.signal.throwIfAborted();
      if (disk) {
        await disk.close();
        disk = undefined;
      }
      if (blob) {
        const a = document.createElement("a");
        a.download = filename;
        a.href = URL.createObjectURL(blob);
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      }
      report(
        missing
          ? "Saved with " + missing + " missing images shown as titles."
          : direct
            ? "Video saved."
            : "Video ready. Check your downloads.",
      );
    } catch (e) {
      report(
        controller.signal.aborted ||
          (e instanceof DOMException && e.name === "AbortError")
          ? "Export cancelled."
          : e instanceof Error
            ? e.message
            : "Video export failed.",
      );
    } finally {
      await disk?.abort().catch(() => {});
      active.current = null;
      work(null);
    }
  }
  return (
    <dialog
      className="movie"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) e.preventDefault();
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        const tile = (e.target as HTMLElement).closest<HTMLElement>(
          "[data-clip]",
        );
        void importFiles(
          Array.from(e.dataTransfer.files),
          tile ? Number(tile.dataset.clip) : undefined,
        );
      }}
      ref={dialog}
      aria-label="Video mode"
      onCancel={(e) => {
        e.preventDefault();
        exit();
      }}
    >
      <div className="movie-head">
        <h2>Video mode</h2>
        <button
          disabled={!!busy}
          title="Return to your wallpaper"
          onClick={exit}
        >
          Close
        </button>
      </div>
      <p>
        Edit scenes below. Video edits stay separate from your wallpaper. New
        files also join your library.
      </p>
      <div className="movie-body">
        <div>
          {total > 0 ? (
            <>
              <MovieEditor
                pages={pages}
                page={page}
                library={albums}
                boxes={boxes}
                visible={!playing && !busy}
                ratio={width / height}
                options={options}
                go={go}
                update={update}
                undo={undo}
                redo={redo}
                canUndo={!!past.current.length}
                canRedo={!!future.current.length}
              >
                <canvas
                  ref={canvas}
                  width={width}
                  height={height}
                  aria-label="Video preview"
                />
              </MovieEditor>
              <div className="movie-transport">
                <button
                  disabled={!!busy}
                  title="Play or pause the movie preview"
                  onClick={() => {
                    if (position >= total) move(0);
                    play(!playing);
                  }}
                >
                  {playing ? "Pause" : "Play"}
                </button>
                <input
                  type="range"
                  min={0}
                  max={total}
                  step={0.05}
                  value={position}
                  disabled={!!busy}
                  aria-label="Video timeline"
                  onChange={(e) => {
                    play(false);
                    move(e.target.valueAsNumber);
                  }}
                />
                <small>
                  {timeLabel(position)} / {timeLabel(total)}
                </small>
              </div>
            </>
          ) : (
            <>
              <p>Add photos to start your movie.</p>
              {!!future.current.length && (
                <button onClick={redo} title="Redo video edit">
                  Redo
                </button>
              )}
              {!!past.current.length && (
                <button onClick={undo} title="Undo video edit">
                  Undo
                </button>
              )}
            </>
          )}
          <strong>
            {items.length} {items.length === 1 ? "image" : "images"} ·{" "}
            {pages.length} {pages.length === 1 ? "scene" : "scenes"} ·{" "}
            {timeLabel(total)}
          </strong>
          <p>
            Close to keep edits. Music must be reselected when you reopen. GIFs
            use a still frame.
          </p>
          <div className="scene-tools">
            <button
              title="Restore library order and original framing. Undo to go back."
              disabled={!!busy || !albums.length}
              onClick={() =>
                commit({ ...doc, timeline: albums, source: "all" }, 0)
              }
            >
              Reset video images
            </button>
            <span>Drop photos onto a tile to insert them.</span>
          </div>
          <label className="movie-import">
            Add photos
            <input
              type="file"
              multiple
              accept="image/*"
              disabled={!!busy}
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = "";
                void importFiles(files);
              }}
            />
          </label>
        </div>
        <fieldset disabled={!!busy}>
          <MovieStyle
            options={options}
            change={change}
            background={baseBackground}
          />
          {(source === "photos" || pictures.length > 0) &&
            pictures.length < timeline.length && (
              <label>
                Include in video
                <select
                  value={source}
                  onChange={(e) => {
                    commit(
                      {
                        ...doc,
                        source: e.target.value === "photos" ? "photos" : "all",
                      },
                      0,
                    );
                  }}
                >
                  <option value="all">
                    All video images ({timeline.length})
                  </option>
                  <option value="photos">
                    Photos only ({pictures.length})
                  </option>
                </select>
              </label>
            )}
          <label>
            Images per scene
            <select
              value={options.perScene}
              onChange={(e) => change({ perScene: Number(e.target.value) })}
            >
              {[1, 2, 3, 4, 6, 8, 9, 12].map((n) => (
                <option key={n} value={n}>
                  {n === 1 ? "1 · Single photo" : "Up to " + n}
                </option>
              ))}
            </select>
          </label>
          <label>
            Seconds per scene · {options.seconds}s
            <input
              type="range"
              min="2"
              max="15"
              value={options.seconds}
              onChange={(e) => change({ seconds: e.target.valueAsNumber })}
            />
          </label>
          <label>
            Transition
            <select
              value={options.transition}
              onChange={(e) =>
                change({
                  transition: e.target.value as MovieOptions["transition"],
                })
              }
            >
              {["Dissolve", "Slide", "Cut"].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label>
            Video size
            <select
              value={options.resolution}
              onChange={(e) => change({ resolution: Number(e.target.value) })}
            >
              {[854, 1280, 1920].map((n) => (
                <option key={n} value={n}>
                  {movieSize(ratio, n).join(" × ")}
                  {n === 1280
                    ? " · Balanced"
                    : n === 854
                      ? " · Fast"
                      : " · High"}
                </option>
              ))}
            </select>
          </label>
          <label>
            Background music · optional
            <input
              type="file"
              accept="audio/*"
              onChange={(e) => {
                if (e.target.files?.[0]) {
                  play(false);
                  music(e.target.files[0]);
                  report("");
                }
              }}
            />
          </label>
          {track && (
            <>
              <audio
                ref={audio}
                loop
                preload="metadata"
                onError={() => report("Unsupported audio. Try MP3 or WAV.")}
              />
              <label>
                Music volume · {Math.round(options.volume * 100)}%
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={options.volume}
                  onChange={(e) =>
                    commit(
                      {
                        ...doc,
                        options: { ...options, volume: e.target.valueAsNumber },
                      },
                      page,
                      true,
                    )
                  }
                />
              </label>
              <button
                title="Remove the soundtrack"
                onClick={() => {
                  play(false);
                  music(undefined);
                  report("");
                  const input = dialog.current?.querySelector<HTMLInputElement>(
                    'input[accept="audio/*"]',
                  );
                  if (input) input.value = "";
                }}
              >
                Remove music
              </button>
            </>
          )}
          <p>
            Music loops or trims to fit, then fades out. Use audio you have
            permission to share.
          </p>
        </fieldset>
      </div>
      {picker && (
        <label className="direct-save">
          <input
            type="checkbox"
            checked={direct}
            disabled={!!busy}
            onChange={(e) => saveDirect(e.target.checked)}
          />
          Save directly to disk to use less memory on long videos
        </label>
      )}
      <div className="movie-footer">
        <div role="status">
          {busy && <span className="spinner" aria-hidden="true" />}
          {status}
        </div>
        <div className="actions">
          <small>WebM · Rendered on this device</small>
          {busy === "export" ? (
            <button
              title="Stop rendering"
              onClick={() => active.current?.abort()}
            >
              Cancel export
            </button>
          ) : (
            <button
              className="export"
              disabled={!!busy || !total}
              onClick={save}
              title="Export all scenes as one WebM video"
            >
              Export movie
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}
