import { SpotifyHelper } from "./SpotifyHelper";
import { desktopInstalled, resolveAlbum } from "./albumLinks";
import { Movie } from "./Movie";
import { restoreLibrary, Studio, useHistory, type Design } from "./Studio";
import { Layout, Direction, Transform } from "./Extras";
import { Media } from "./Media";
import { Theme } from "./Theme";
import { Appearance, ImageEditor } from "./Design";
import { useDisplay, suggestGrid, fitMix } from "./display";
import { DisplayControls } from "./DisplayControls";
import { restorePhotos, importPhotos, isPhoto } from "./photos";
import { Arrange } from "./Arrange";
import { useEffect, useRef, useState, useMemo } from "react";
import { createRoot } from "react-dom/client";
import {
  Disc3,
  Download,
  Shuffle,
  Pause,
  Play,
  Maximize,
  Grid2X2,
  Timer,
  Leaf,
  Minus,
  Plus,
  MousePointer2,
  Minimize,
  Sparkle,
} from "lucide-react";
import "@fontsource-variable/dm-sans";
import "@fontsource/dm-serif-display";
import "./style.css";
import "./wall.css";
import { BatchReplace } from "./Replace";
import { Library } from "./Library";
import { seed } from "./music";
import {
  currentSettings,
  effects,
  mount,
  prepare,
  type Album,
  type Settings,
} from "./wall";
import { download } from "./export";
const defaults: Settings = {
  effect: "Flipping covers",
  displayMode: "auto",
  cols: 5,
  rows: 3,
  speed: 10,
  eco: false,
  spotify: true,
  sizing: "auto",
};
function restore(): { albums: Album[]; settings: Settings } {
  try {
    const saved = localStorage.getItem("after-hours-v1");
    if (saved) {
      const parsed = JSON.parse(saved);
      if (!Array.isArray(parsed?.albums)) throw Error("Missing library");
      const savedSettings = currentSettings(parsed.settings) as Settings & {
        screenRatio?: number;
      };
      const legacyCustom =
        !savedSettings.displayMode &&
        (savedSettings.layout ||
          savedSettings.screenRatio ||
          savedSettings.cols !== 5 ||
          savedSettings.rows !== 3);
      return {
        albums: restoreLibrary(parsed.albums),
        settings: {
          ...defaults,
          ...savedSettings,
          ...(legacyCustom ? { displayMode: "custom" } : {}),
        },
      };
    }
  } catch {}
  return { albums: seed.slice(0, 18), settings: defaults };
}
function Step({
  name,
  n,
  onChange,
}: {
  name: string;
  n: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="step-field">
      <label>{name === "rows" ? "Rows" : "Columns"}</label>
      <div className="step flex items-center justify-between">
        <button
          title={"Decrease " + name}
          aria-label={"Decrease " + name}
          disabled={n <= 1}
          onClick={() => onChange(n - 1)}
        >
          <Minus size={13} />
        </button>
        {n}
        <button
          title={"Increase " + name}
          aria-label={"Increase " + name}
          disabled={n >= 12}
          onClick={() => onChange(n + 1)}
        >
          <Plus size={13} />
        </button>
      </div>
    </div>
  );
}
function App({ initial }: { initial: ReturnType<typeof restore> }) {
  const [canvasRevision, resetDraft] = useState(0);
  const [draftMovie, trackMovie] = useState<Settings["movie"]>();
  const [movie, showMovie] = useState(false);
  const [editing, edit] = useState(false);

  const [albums, change] = useState(initial.albums),
    [s, set] = useState(initial.settings),
    [manualPause, pause] = useState(false),
    [reduced, setReduced] = useState(
      () => matchMedia("(prefers-reduced-motion: reduce)").matches,
    ),
    [overrideMotion, override] = useState(false),
    [full, expand] = useState(false);
  const paused = manualPause || (reduced && !overrideMotion);
  useEffect(() => {
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    function sync() {
      setReduced(media.matches);
      override(false);
    }
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  const [storageError, storageFailed] = useState(false);
  const [progress, setProgress] = useState(""),
    [message, setMessage] = useState("");
  const [replacingGroup, replaceGroup] = useState(false);
  const messageTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(messageTimer.current), []);
  function notify(text: string, ms = 6500) {
    window.clearTimeout(messageTimer.current);
    setMessage(text);
    messageTimer.current = window.setTimeout(() => setMessage(""), ms);
  }
  const [batch, batchMode] = useState(false),
    [chosen, choose] = useState<number[]>([]);

  // Selection indexes refer to the current arrangement, never to a replacement
  // library or a previous grid. Framing edits leave the same selection intact.
  const screen = useDisplay();
  const selectionKey = JSON.stringify([
    screen.width,
    screen.height,
    albums.map((a) => a.id),
    s.layout,
    s.smart,
    s.cols,
    s.rows,
    s.displayMode,
    s.tiledPhoto,
  ]);
  useEffect(() => {
    replaceGroup(false);
    choose((current) => (current.length ? [] : current));
  }, [selectionKey]);
  function restoreDesign(d: Design) {
    change(d.albums);
    set(d.settings);
    choose([]);
    select(undefined);
  }
  const history = useHistory({ albums, settings: s }, restoreDesign);
  const solo = albums.length === 1 && isPhoto(albums[0]);
  const single = solo && s.tiledPhoto !== albums[0].id;
  const auto = s.displayMode === "auto";
  const target = auto ? screen : s.target || screen;
  const ratio = target.width / target.height;
  const requested = useMemo(
    () =>
      auto
        ? suggestGrid(screen.width, screen.height)
        : { cols: s.cols, rows: s.rows },
    [screen, auto, s.cols, s.rows],
  );
  const grid = useMemo(
    () =>
      auto && s.uniqueMix && !s.smart && !solo
        ? fitMix(requested, albums.length)
        : requested,
    [auto, requested, s.uniqueMix, s.smart, solo, albums.length],
  );
  function customize(cols: number, rows: number) {
    set({ ...s, displayMode: "custom", target, cols, rows });
  }
  // Preserve the user's grid for when they add more items.
  const display = useMemo<Settings>(
    () =>
      single
        ? {
            ...s,
            displayMode: "custom",
            cols: 1,
            rows: 1,
            layout: undefined,
          }
        : { ...s, ...grid },
    [s, single, grid],
  );
  const [missingLinks, reportMissing] = useState<Album[]>([]);
  const [desktop, setDesktop] = useState<boolean | null>(null);
  useEffect(() => {
    if (s.spotify) void desktopInstalled().then(setDesktop);
  }, [s.spotify]);
  const needsLink = albums.filter(
    (a) => !a.spotifyId && missingLinks.some((m) => m.id === a.id),
  );
  async function save() {
    try {
      notify(await download(albums, display, setProgress, reportMissing));
    } catch (error) {
      notify(
        error instanceof Error && error.message === "Photo unavailable"
          ? "A saved photo is missing. Replace it before exporting."
          : "Export failed. Try a smaller collection.",
      );
    } finally {
      setProgress("");
    }
  }
  const [retryArt, reloadArt] = useState(0);
  const wall = useRef<HTMLDivElement>(null);
  useEffect(
    () =>
      mount(
        wall.current!,
        albums.map(prepare),
        display,
        wall.current!.dataset.paused === "true",
        undefined,
        undefined,
        desktop,
        async (index) => {
          const album = albums[index];
          const tab =
            desktop === false ? window.open("about:blank", "_blank") : null;
          if (tab) tab.opener = null;
          notify("Checking Spotify link…");
          const id = await resolveAlbum(album);
          if (!id) {
            tab?.close();
            reportMissing((list) => [
              ...list.filter((a) => a.id !== album.id),
              album,
            ]);
            notify("No Spotify album link found. Add one in Edit.");
            return;
          }
          notify("");
          if (desktop === false) {
            if (tab)
              tab.location.replace("https://open.spotify.com/album/" + id);
            else notify("Allow pop-ups to open the Spotify web player.");
          } else location.assign("spotify:album:" + id);
        },
      ),
    [albums, display, editing, full, retryArt, desktop],
  );
  useEffect(() => {
    wall.current!.dispatchEvent(new Event("playback"));
  }, [paused, movie]);

  useEffect(() => {
    try {
      localStorage.setItem(
        "after-hours-v1",
        JSON.stringify({
          albums: albums.map(({ photo, ...a }) => a),
          settings: draftMovie ? { ...s, movie: draftMovie } : s,
        }),
      );
      storageFailed(false);
    } catch {
      storageFailed(true);
    }
  }, [albums, s, draftMovie]);
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("dialog[open]"))
        expand(false);
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, []);
  const [tileRatio, setTileRatio] = useState(1);
  const slot = useRef(0);
  const [selected, select] = useState<Album>();
  const [removed, remember] = useState<Album>();
  useEffect(() => {
    if (removed && albums.includes(removed)) {
      remember(undefined);
      return;
    }
    if (removed) {
      const id = setTimeout(() => remember(undefined), 5000);
      return () => clearTimeout(id);
    }
  }, [removed, albums]);
  function remove(item: Album) {
    remember(item);
    updateLibrary(albums.filter((a) => a.id !== item.id));
    select(undefined);
  }
  function order() {
    return Array.from(
      wall.current!.querySelectorAll<HTMLElement>(":scope > [data-slot]"),
      (b) => albums[Number(b.dataset.album)]?.id ?? "",
    );
  }
  function transform(fn: (a: Album) => Album) {
    const ids = order().filter((_, i) => chosen.includes(i));
    change(albums.map((a) => (ids.includes(a.id) ? fn(a) : a)));
  }
  function deleteTiles(indices: number[]) {
    const ids = order().filter((_, i) => indices.includes(i));
    updateLibrary(albums.filter((a) => !ids.includes(a.id)));
    choose([]);
  }
  useEffect(() => {
    if (!editing) return;
    wall.current
      ?.querySelectorAll<HTMLElement>("[data-slot]")
      .forEach((tile) => {
        const active = chosen.includes(Number(tile.dataset.slot));
        tile.setAttribute("aria-pressed", String(active));
      });
  }, [chosen, editing, albums, display, full, retryArt]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        !editing ||
        document.querySelector("dialog[open]") ||
        (e.target as HTMLElement).matches(
          "textarea,input,select,[contenteditable]",
        )
      )
        return;
      if (e.key === "Escape") {
        choose([]);
        batchMode(false);
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "a") {
        e.preventDefault();
        batchMode(true);
        choose(order().flatMap((id, i) => (id ? [i] : [])));
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        const focused = (e.target as HTMLElement).closest<HTMLElement>(
          "[data-slot]",
        );
        if (chosen.length || focused) {
          e.preventDefault();
          deleteTiles(chosen.length ? chosen : [Number(focused?.dataset.slot)]);
        }
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const latest = useRef({ albums, s });
  latest.current = { albums, s };
  const [imports, setImports] = useState(0);
  async function dropFiles(files: File[], at: number) {
    setImports((n) => n + 1);
    try {
      const photos = await importPhotos(files);
      if (latest.current.albums !== albums || latest.current.s !== s) {
        change((current) => [...photos, ...current]);
        notify(
          "The grid changed while importing. Your photos are in the library.",
          4500,
        );
        return;
      }
      const layout = order();
      edit(true);
      if (!layout.length) {
        change(photos);
        set({ ...s, layout: undefined, uniqueMix: false });
        return;
      }
      for (let i = 0; i < Math.min(photos.length, layout.length); i++)
        layout[(at + i) % layout.length] = photos[i].id;
      change([...albums, ...photos]);
      set({ ...s, layout });
    } catch {
      notify("Choose a readable photo or GIF.", 4000);
    } finally {
      setImports((n) => n - 1);
    }
  }
  function openImage(e: React.MouseEvent | React.KeyboardEvent) {
    if (!editing) return;
    const tile = (e.target as HTMLElement).closest<HTMLElement>("[data-slot]");
    if (!tile) return;
    e.preventDefault();
    slot.current = Number(tile.dataset.slot);
    if (
      (e.type !== "contextmenu" || e.ctrlKey) &&
      (batch || e.shiftKey || e.metaKey || e.ctrlKey) &&
      tile.dataset.album !== "-1"
    ) {
      const i = slot.current;
      batchMode(true);
      choose((current) =>
        current.includes(i) ? current.filter((n) => n !== i) : [...current, i],
      );
      return;
    }
    setTileRatio(tile.clientWidth / Math.max(1, tile.clientHeight));
    select(
      albums[Number(tile.dataset.album)] ?? {
        id: "",
        title: "Empty square",
        artist: "",
      },
    );
  }
  function replaceGroupTiles(images: Album[]) {
    const layout = order();
    const removedIds = new Set(chosen.map((i) => layout[i]));
    chosen.forEach((index, i) => {
      layout[index] = images[i].id;
    });
    const retained = albums.filter(
      (a) => !removedIds.has(a.id) || layout.includes(a.id),
    );
    const library = new Map(retained.map((a) => [a.id, a]));
    for (const image of images) library.set(image.id, image);
    change([...library.values()]);
    set({
      ...s,
      layout,
      tiledPhoto:
        library.size === 1 && layout.length > 1 ? images[0].id : s.tiledPhoto,
    });
    replaceGroup(false);
    choose([]);
    batchMode(false);
  }
  function replaceTile(image: Album) {
    if (!wall.current || !selected) return;
    const layout = Array.from(
      wall.current.querySelectorAll<HTMLElement>(":scope > [data-slot]"),
      (tile) => albums[Number(tile.dataset.album)]?.id ?? "",
    );
    layout[slot.current] = image.id;
    const existing = albums.some((a) => a.id === image.id);
    const keep =
      !selected.id || layout.includes(selected.id) || (existing && s.uniqueMix);
    const updated = keep
      ? [...albums]
      : albums.filter((a) => a.id !== selected.id);
    if (!existing) updated.push(image);

    change(updated);
    set({
      ...s,
      layout,
      ...(single && !isPhoto(image)
        ? { displayMode: "custom" as const, target, rows: 1, cols: 1 }
        : {}),
      tiledPhoto:
        updated.length === 1 && layout.length > 1 ? image.id : s.tiledPhoto,
    });
    select(undefined);
  }
  function updateLibrary(updated: Album[]) {
    change(updated);
    if (
      !updated.length ||
      !albums.some((old) => updated.some((item) => item.id === old.id))
    ) {
      set({ ...s, layout: undefined, uniqueMix: false, tiledPhoto: undefined });
      return;
    }
    if (
      !s.layout ||
      (albums.length === updated.length &&
        albums.every((a, i) => a.id === updated[i].id))
    )
      return;
    const ids = updated.map((a) => a.id);
    const layout = s.layout.filter((id) => ids.includes(id));
    layout.unshift(...ids.filter((id) => !albums.some((a) => a.id === id)));
    for (const id of ids) if (!layout.includes(id)) layout.push(id);
    set({ ...s, layout: layout.slice(0, grid.rows * grid.cols) });
  }
  const matchedRows = Math.max(
    1,
    Math.min(12, Math.round(requested.cols / ratio)),
  );
  const capacity = grid.cols * grid.rows;
  const placed =
    s.layout
      ?.slice(0, capacity)
      .filter((id) => albums.some((a) => a.id === id)) ?? [];
  const empty =
    s.uniqueMix && !solo
      ? Math.max(
          0,
          capacity - albums.length - placed.length + new Set(placed).size,
        )
      : 0;
  const ownTarget =
    target.width !== screen.width || target.height !== screen.height;
  function shuffle() {
    choose([]);
    const a = [...albums];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    change(a);
    set({ ...s, layout: undefined });
  }
  return (
    <>
      <header>
        <div className="wrap flex items-center justify-between">
          <div className="brand flex items-center gap-3">
            <span className="logo">
              <Disc3 size={35} />
              <Sparkle size={15} fill="currentColor" />
            </span>
            <div>
              <h1>
                Animated Album <span>Collage Studio</span>
              </h1>
              <p>
                Turn album covers, photos and GIFs into wallpapers and videos.
              </p>
            </div>
          </div>
          <div className="download-actions">
            <Media albums={albums} settings={display} target={target} />
            <button
              aria-describedby="wallpaper-description"
              title="Download as index.html for Plash or Lively. Remove any number added by your browser."
              className="export flex items-center gap-2"
              disabled={!albums.length || !!progress}
              onClick={save}
            >
              {progress ? (
                <span className="spinner" aria-hidden="true" />
              ) : (
                <Download size={17} />
              )}
              {progress || (
                <span>
                  Export HTML
                  <small id="wallpaper-description" aria-hidden="true">
                    Interactive wallpaper
                  </small>
                </span>
              )}
            </button>
          </div>
          <Theme />
        </div>
      </header>
      {storageError && (
        <p className="wrap" role="alert">
          Auto-save is unavailable. Export your work before closing this tab.
        </p>
      )}
      {(imports > 0 || message) && (
        <div
          role="status"
          className="fixed bottom-5 left-1/2 z-10 -translate-x-1/2 rounded-xl bg-pink-100 px-5 py-3 text-stone-900 shadow-lg"
        >
          {(imports > 0 || message === "Checking Spotify link…") && (
            <span className="spinner" aria-hidden="true" />
          )}
          {imports ? "Importing images…" : message}
        </div>
      )}
      <nav className="mobile-jumps" aria-label="Jump to editor section">
        <a href="#wallpaper">Preview</a>
        <a href="#library">Library</a>
        <a href="#canvas">Canvas</a>
        <a href="#motion">Motion</a>
      </nav>
      <main className="wrap">
        <div className="left min-w-0">
          <section id="wallpaper" className={full ? "full" : ""}>
            <div className="editor-toolbar">
              <Studio
                doc={{ albums, settings: s }}
                history={history}
                load={(d) =>
                  restoreDesign({
                    ...d,
                    settings: { ...defaults, ...currentSettings(d.settings) },
                  })
                }
                clear={() => {
                  restoreDesign({ albums: [], settings: defaults });
                  edit(true);
                  batchMode(false);
                }}
              />
              <div className="bar flex items-center justify-between">
                <div className="mode" role="group" aria-label="Wallpaper mode">
                  <button
                    title="Watch the wallpaper loop"
                    aria-pressed={!editing}
                    onClick={() => {
                      edit(false);
                      batchMode(false);
                      choose([]);
                    }}
                  >
                    Preview
                  </button>
                  <button
                    title="Hold the starting grid still to rearrange covers"
                    aria-pressed={editing}
                    onClick={() => edit(true)}
                  >
                    Edit
                  </button>
                  <button
                    title="Create a long collage video with music"
                    aria-haspopup="dialog"
                    onClick={() => showMovie(true)}
                  >
                    Video mode
                  </button>
                </div>
                <div className="flex gap-2">
                  {(
                    [
                      [Shuffle, "Shuffle", shuffle],
                      [
                        paused ? Play : Pause,
                        paused ? "Play" : "Pause",
                        () => {
                          pause(!paused);
                          override(paused && reduced);
                        },
                      ],
                      [
                        full ? Minimize : Maximize,
                        full ? "Exit fullscreen" : "Fullscreen",
                        () => expand(!full),
                      ],
                    ] as const
                  )
                    .filter(
                      ([, label]) =>
                        (!editing &&
                          albums.length > 1 &&
                          s.effect !== "Still") ||
                        !["Pause", "Play"].includes(label),
                    )
                    .map(([Icon, label, action]) => (
                      <button
                        key={label}
                        aria-describedby={"tip-" + label.replaceAll(" ", "-")}
                        aria-label={label}
                        disabled={label === "Shuffle" && albums.length < 2}
                        onClick={action}
                      >
                        <Icon size={16} />
                        <span
                          role="tooltip"
                          id={"tip-" + label.replaceAll(" ", "-")}
                        >
                          {label === "Shuffle"
                            ? "Shuffle the album order"
                            : label === "Pause"
                              ? "Pause wallpaper animation"
                              : label === "Play"
                                ? "Resume wallpaper animation"
                                : label === "Fullscreen"
                                  ? "Expand to full screen"
                                  : "Exit full screen"}
                        </span>
                      </button>
                    ))}
                </div>
              </div>
            </div>
            {editing && (
              <div className="studio-tools">
                <button
                  title="Shift-click, ⌘-click (Mac) or Ctrl-click (Windows/Linux) to toggle tiles. Esc clears selection."
                  aria-pressed={batch}
                  onClick={() => {
                    batchMode(!batch);
                    choose([]);
                  }}
                >
                  {batch ? "Done selecting" : "Select multiple"}
                </button>
                {chosen.length > 0 && (
                  <>
                    <span role="status">{chosen.length} selected</span>
                    <button
                      title="Replace the highlighted tiles in selection order"
                      onClick={() => replaceGroup(true)}
                    >
                      Replace selected
                    </button>
                    <Transform apply={transform} />
                    <button
                      title="Remove selected images and all their copies"
                      onClick={() => deleteTiles(chosen)}
                    >
                      Delete selected
                    </button>
                  </>
                )}
              </div>
            )}
            <div
              className="stage"
              style={{
                aspectRatio: ratio,
                maxWidth: ratio * (full ? 80 : 78) + "vh",
                height: "auto",
                marginInline: "auto",
              }}
            >
              <Arrange
                editing={editing}
                wall={wall}
                chosen={chosen}
                files={dropFiles}
                albums={albums}
                settings={display}
                apply={(updated, layout) => {
                  change(updated);
                  choose([]);
                  set({ ...s, layout });
                }}
              >
                <div
                  ref={wall}
                  onClick={openImage}
                  onContextMenu={openImage}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") openImage(e);
                  }}
                  data-editing={editing}
                  data-paused={paused || editing || movie}
                  className="wall"
                />
              </Arrange>
            </div>
            <div className="art-warning">
              Some covers couldn’t load.{" "}
              <button
                title="Try downloading missing album artwork again"
                onClick={() => reloadArt((n) => n + 1)}
              >
                Retry artwork
              </button>
            </div>
            <div className="preview-info">
              <p className="hint flex gap-2 items-center">
                <MousePointer2 size={14} />
                {!albums.length
                  ? "Search the library or add photos to get started."
                  : editing
                    ? "Drag to move · Click to edit · Shift-click to select several"
                    : reduced &&
                        paused &&
                        s.effect !== "Still" &&
                        albums.length > 1
                      ? "Reduced motion is on. Press Play to animate this preview."
                      : albums.length > capacity
                        ? s.effect === "Still"
                          ? `Showing ${capacity} of ${albums.length}. Choose an animation to cycle through the rest.`
                          : `${capacity} of ${albums.length} visible. The rest rotate in during playback.`
                        : "Choose Edit to move, crop or replace images."}
              </p>
              {albums.some((a) => !isPhoto(a)) && !full && (
                <a
                  className="spotify-jump"
                  href="#spotify-links"
                  title="Choose how albums open in your exported wallpaper"
                >
                  {s.spotify && needsLink.length
                    ? "Fix missing Spotify links"
                    : "Spotify settings"}{" "}
                  ↓
                </a>
              )}
              <small>
                {target.width} × {target.height} ·{" "}
                {single
                  ? "Single photo"
                  : s.smart
                    ? "Smart layout"
                    : display.cols + " × " + display.rows + " grid"}
              </small>
            </div>
          </section>
          <div id="canvas" className="controls panel">
            <div className="section-heading">
              <h2>Canvas & layout</h2>
              <button
                title="Restore screen size, regular grid, image fit, spacing, corners and background. Keep images and motion."
                onClick={() => {
                  resetDraft((n) => n + 1);
                  set({
                    ...s,
                    displayMode: "auto",
                    preset: undefined,
                    target: undefined,
                    cols: defaults.cols,
                    rows: defaults.rows,
                    smart: false,
                    tiledPhoto: undefined,
                    sizing: defaults.sizing,
                    gap: 1,
                    radius: 0,
                    background: "#24191a",
                  });
                }}
              >
                Reset canvas
              </button>
            </div>
            <DisplayControls
              key={
                canvasRevision +
                ":" +
                s.displayMode +
                ":" +
                target.width +
                "x" +
                target.height
              }
              screen={screen}
              settings={s}
              change={set}
              single={single}
            />
            <Layout s={s} set={set} />{" "}
            <div>
              <strong>
                <Grid2X2 />
                {single ? "Single photo" : "Grid size"}
                {solo ? (
                  <button
                    className="match"
                    title={
                      single
                        ? "Repeat this photo across the grid"
                        : "Show this photo once"
                    }
                    onClick={() =>
                      set({
                        ...s,
                        tiledPhoto: single ? albums[0].id : undefined,
                        ...(single ? { smart: false, uniqueMix: false } : {}),
                      })
                    }
                  >
                    {single ? "Tile photo" : "Show once"}
                  </button>
                ) : (
                  <button
                    className="match"
                    aria-describedby="match-tip"
                    onClick={() => customize(requested.cols, matchedRows)}
                  >
                    {ownTarget ? "Match target" : "Match screen"} ·{" "}
                    {requested.cols} × {matchedRows}
                    <span role="tooltip" id="match-tip">
                      Detected screen: {screen.width} × {screen.height} CSS px.{" "}
                      {ownTarget &&
                        "Using your custom target of " +
                          target.width +
                          " × " +
                          target.height +
                          " px instead. "}
                      Keeps {requested.cols}{" "}
                      {requested.cols === 1 ? "column" : "columns"} and sets the
                      grid to {matchedRows} {matchedRows === 1 ? "row" : "rows"}{" "}
                      for nearly square tiles. Click to apply this
                      recommendation.
                    </span>
                  </button>
                )}
              </strong>
              {single ? (
                <p className="text-[13px]">
                  One image fills the canvas. Add more to restore your grid.
                </p>
              ) : (
                <div className="flex gap-2 items-center">
                  <Step
                    name="columns"
                    n={requested.cols}
                    onChange={(cols) => customize(cols, requested.rows)}
                  />
                  <Step
                    name="rows"
                    n={requested.rows}
                    onChange={(rows) => customize(requested.cols, rows)}
                  />
                </div>
              )}
            </div>
            {!s.smart && empty > 0 && albums.length > 0 && (
              <div className="grid-notice col-span-full">
                <button
                  className="upload"
                  title="Expand images to use every row without duplicates"
                  onClick={() => set({ ...s, smart: true })}
                >
                  Smart layout
                </button>
                <p>
                  {grid.cols} × {grid.rows} grid · {empty} of {capacity} squares
                  left empty to avoid repeats. Choose + in Edit to add an image.
                </p>
                <button
                  className="upload"
                  title="Use a smaller grid without repeating any images"
                  onClick={() => {
                    const size = fitMix(grid, albums.length);
                    customize(size.cols, size.rows);
                  }}
                >
                  Fit to selection
                </button>
                <button
                  className="upload"
                  title="Allow images to repeat to fill all empty squares"
                  onClick={() => set({ ...s, uniqueMix: false })}
                >
                  Fill with repeats
                </button>
              </div>
            )}
            {grid !== requested && (
              <p className="col-span-full text-[13px]">
                Showing {grid.cols} × {grid.rows} to avoid repeats. Add more
                items to fill the requested {requested.cols} × {requested.rows}{" "}
                grid.
              </p>
            )}
            <div className="sizing">
              <div>
                <strong>Image fit</strong>
                <p>
                  {s.sizing === "auto"
                    ? "Fills each tile by default. Choose Fit to see the whole image."
                    : s.sizing === "fit"
                      ? "Show each image in full with softly blurred edges."
                      : "Fill each tile by cropping the edges."}
                </p>
              </div>
              <div className="fit-options" role="group" aria-label="Image fit">
                {(["auto", "fill", "fit"] as const).map((mode) => (
                  <button
                    key={mode}
                    aria-pressed={s.sizing === mode}
                    title={
                      mode === "auto"
                        ? "Fill each tile with the image by default"
                        : mode === "fit"
                          ? "Show entire images without cropping"
                          : "Crop to fill each tile"
                    }
                    onClick={() => set({ ...s, sizing: mode })}
                  >
                    {mode[0].toUpperCase() + mode.slice(1)}
                  </button>
                ))}
              </div>
            </div>
            <Appearance wall={wall} s={s} set={set} />
          </div>
          <div id="motion" className="controls panel motion-panel">
            <div className="section-heading">
              <h2>Motion</h2>
              <button
                title="Restore random flips, alternating direction, 10-second cycles and battery saver off"
                onClick={() =>
                  set({
                    ...s,
                    effect: defaults.effect,
                    speed: defaults.speed,
                    eco: defaults.eco,
                    direction: undefined,
                  })
                }
              >
                Reset motion
              </button>
            </div>
            <div>
              <strong>
                <Sparkle />
                Animation effect
              </strong>
              <select
                title="Choose how images move, or select Still for no animation"
                aria-label="Animation effect"
                value={s.effect}
                onChange={(e) =>
                  set({ ...s, effect: e.target.value as Settings["effect"] })
                }
              >
                {effects.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
              {s.effect === "Flipping covers" && (
                <p className="mt-2 text-[13px]">
                  One random tile at a time, across the whole grid.
                </p>
              )}
              {s.effect === "Flip by row" && (
                <p className="mt-2 text-[13px]">
                  One row at a time, from top to bottom.
                </p>
              )}
              {s.effect === "Flip by column" && (
                <p className="mt-2 text-[13px]">
                  One column at a time, from left to right.
                </p>
              )}
            </div>
            {s.effect !== "Still" && <Direction s={s} set={set} />}
            {s.effect !== "Still" ? (
              <>
                <div>
                  <strong>
                    <Timer />
                    Cycle time <span className="ml-auto">{s.speed}s</span>
                  </strong>
                  <input
                    aria-label="Animation interval"
                    title="Seconds per animation cycle"
                    type="range"
                    min="2"
                    max="30"
                    value={s.speed}
                    onChange={(e) => set({ ...s, speed: +e.target.value })}
                  />
                </div>
                <div className="battery">
                  <strong>
                    <Leaf />
                    Battery saver
                  </strong>
                  <button
                    title="Slow the animation to half speed"
                    aria-describedby="battery-help"
                    role="switch"
                    aria-label="Battery saver"
                    aria-checked={s.eco}
                    onClick={() => set({ ...s, eco: !s.eco })}
                  >
                    <i />
                  </button>{" "}
                  {s.eco ? "On" : "Off"}
                  <p id="battery-help">
                    Calmer motion when unplugged. Each cycle takes {s.speed * 2}
                    s instead of {s.speed}s.
                  </p>
                </div>
              </>
            ) : (
              <p className="col-span-full text-sm">
                Still keeps your layout motionless in both the preview and the
                exported wallpaper.
              </p>
            )}
            <div className="spotify-control" id="spotify-links" tabIndex={-1}>
              <div>
                <strong>
                  <MousePointer2 />
                  Double-click albums to open Spotify
                </strong>
                <p id="spotify-help">
                  {s.spotify
                    ? "In Plash, enable Browsing Mode and external links. In Lively, enable mouse input."
                    : "Album links are off. Custom photo links still work."}
                </p>
                {s.spotify && <SpotifyHelper installed={desktop} />}
                {s.spotify && needsLink.length > 0 && (
                  <details open>
                    <summary>
                      Missing Spotify links ({needsLink.length})
                    </summary>
                    <p>
                      Choose a cover to paste its album link, then export again.
                      Until then these covers have no link.
                    </p>
                    {needsLink.map((a) => (
                      <button
                        key={a.id}
                        className="block underline"
                        title="Add a direct Spotify album link"
                        onClick={() => select(a)}
                      >
                        {a.artist} — {a.title}
                      </button>
                    ))}
                  </details>
                )}
              </div>
              <button
                role="switch"
                title="Enable or disable Spotify links on album covers"
                aria-label="Open albums in Spotify"
                aria-describedby="spotify-help"
                aria-checked={s.spotify}
                onClick={() => set({ ...s, spotify: !s.spotify })}
              >
                <i />
              </button>
            </div>
          </div>
        </div>
        <Library
          retryArt={retryArt}
          cells={requested.cols * requested.rows}
          uniqueMix={s.uniqueMix}
          layout={s.layout}
          applyMix={(items, layout, uniqueMix) => {
            change(items);
            set((previous) => ({ ...previous, layout, uniqueMix }));
          }}
          editing={editing}
          albums={albums}
          change={updateLibrary}
        />
      </main>
      {replacingGroup && chosen.length > 0 && (
        <BatchReplace
          items={albums}
          indices={chosen}
          blocked={
            s.smart || s.uniqueMix
              ? order().filter((_, i) => !chosen.includes(i))
              : []
          }
          replace={replaceGroupTiles}
          close={() => replaceGroup(false)}
        />
      )}
      {movie && (
        <Movie
          albums={albums}
          ratio={ratio}
          background={s.background ?? "#24191a"}
          saved={s.movie}
          onDraft={trackMovie}
          close={(draft) => {
            trackMovie(undefined);
            if (draft) set((prev) => ({ ...prev, movie: draft }));
            showMovie(false);
          }}
          add={(photos) => change((current) => [...current, ...photos])}
        />
      )}
      {selected && (
        <ImageEditor
          ratio={tileRatio}
          sizing={s.sizing}
          items={albums}
          replace={replaceTile}
          blocked={s.smart ? order() : undefined}
          item={selected}
          close={() => select(undefined)}
          remove={() => remove(selected)}
          save={(item) => {
            change(albums.map((a) => (a.id === item.id ? item : a)));
            select(undefined);
          }}
        />
      )}
      {removed && (
        <div role="status" className="undo-banner">
          <span className="truncate">Removed {removed.title}</span>
          <span>Undo with ⌘/Ctrl Z</span>
        </div>
      )}
      <footer className="wrap flex justify-between">
        <span>
          Music data from <a href="https://musicbrainz.org/">MusicBrainz</a>,
          artwork from the{" "}
          <a href="https://coverartarchive.org/">Cover Art Archive</a>. Artwork
          belongs to its owners. Not affiliated with Spotify.
        </span>
      </footer>
    </>
  );
}
async function start() {
  const initial = restore();
  try {
    initial.albums = await restorePhotos(initial.albums);
  } catch {
    console.warn("Local photos unavailable");
  }
  createRoot(document.getElementById("root")!).render(
    <App initial={initial} />,
  );
}
void start();
