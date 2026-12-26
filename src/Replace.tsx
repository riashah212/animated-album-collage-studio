import { useEffect, useRef, useState } from "react";
import { matches, search } from "./music";
import { importPhotos, discardPhotos } from "./photos";
import { art, type Album } from "./wall";

export function Replace({
  items,
  current,
  blocked,
  group,
  replace,
  back,
}: {
  items: Album[];
  current?: Album;
  blocked?: string[];
  group?: {
    indices: number[];
    blocked: string[];
    apply: (items: Album[]) => void;
  };
  replace: (image: Album) => void;
  back: () => void;
}) {
  const [queue, enqueue] = useState<(Album | File)[]>([]);
  const count = group?.indices.length ?? 1;
  const remaining = count - queue.length;
  function add(files: File[]) {
    if (files.length > remaining) {
      warn(
        "Choose up to " + remaining + " more files, or remove an item first.",
      );
      return;
    }
    warn("");
    enqueue([...queue, ...files]);
  }
  async function applyGroup() {
    if (!group || remaining || busy) return;
    loading(true);
    warn("");
    try {
      const files = queue.filter((item): item is File => item instanceof File);
      const photos = files.length ? await importPhotos(files) : [];
      if (!file.current?.isConnected || photos.length !== files.length) {
        discardPhotos(photos);
        warn("Some files could not be read. Check your choices and try again.");
        return;
      }
      let i = 0;
      group.apply(
        queue.map((item) => (item instanceof File ? photos[i++] : item)),
      );
    } catch {
      warn("Could not import these files. Try JPEG, PNG or GIF.");
    } finally {
      loading(false);
    }
  }
  const [query, type] = useState("");
  const [remote, results] = useState<Album[]>([]);
  const [status, report] = useState("");
  const [error, warn] = useState("");
  const [busy, loading] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const term = query.trim();
  useEffect(() => {
    results([]);
    report("");
    if (!term) return;
    const controller = new AbortController();
    report("Searching…");
    const timer = setTimeout(() => {
      search(term, false, controller.signal)
        .then((rows) => {
          if (!controller.signal.aborted) {
            results(rows);
            report("");
          }
        })
        .catch(() => {
          if (!controller.signal.aborted)
            report(
              "Online search unavailable. Try a saved image or upload a file.",
            );
        });
    }, 220);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [term]);
  const pool = new Map<string, Album>();
  for (const item of term ? [...matches(term, [], items), ...remote] : items) {
    if (
      item.id !== current?.id &&
      !pool.has(item.id) &&
      !blocked?.includes(item.id) &&
      !group?.blocked.includes(item.id) &&
      !queue.some((q) => !(q instanceof File) && q.id === item.id)
    )
      pool.set(item.id, items.find((a) => a.id === item.id) ?? item);
  }
  return (
    <div className="replacement">
      {group ? (
        <>
          <h2>
            Replace {count} {count === 1 ? "tile" : "tiles"}
          </h2>
          <p>
            Choose files or albums in the order you selected the tiles. Tile
            numbers run left to right, starting at the top.
          </p>
          <ol className="replacement-queue">
            {group.indices.map((slot, i) => {
              const item = queue[i];
              return (
                <li key={slot}>
                  <span>Tile {slot + 1}</span>
                  <strong className="truncate">
                    {item instanceof File
                      ? item.name
                      : (item?.title ?? "Choose an image")}
                  </strong>
                  {item && (
                    <button
                      disabled={busy}
                      title={"Remove choice for tile " + (slot + 1)}
                      onClick={() => {
                        enqueue(queue.filter((_, j) => j !== i));
                        warn("");
                      }}
                    >
                      Remove
                    </button>
                  )}
                </li>
              );
            })}
          </ol>
          <div className="actions">
            <button onClick={back}>Cancel</button>
            <button
              className="export"
              disabled={busy || remaining > 0}
              onClick={applyGroup}
            >
              {busy
                ? "Importing…"
                : remaining
                  ? queue.length + " of " + count + " chosen"
                  : "Apply replacements"}
            </button>
          </div>
        </>
      ) : (
        <>
          <button title="Return to image settings" onClick={back}>
            ← Back
          </button>
          <h2>{current?.id ? "Replace this tile" : "Add to this square"}</h2>
          <p>
            {blocked
              ? "Smart layout uses each image once. Choose an image not already on the grid, or drag tiles to swap them."
              : "Choose an image for this square only. Other squares stay in place."}
          </p>
        </>
      )}
      <button
        className="upload"
        title="Choose a photo or animated GIF from your device"
        disabled={busy || !remaining}
        onClick={() => file.current?.click()}
      >
        {busy
          ? "Importing…"
          : group
            ? "Upload photos or GIFs"
            : "Upload photo or GIF"}
      </button>
      <input
        type="file"
        multiple={!!group}
        hidden
        ref={file}
        accept="image/*"
        aria-label="Replacement photo or GIF"
        onChange={async (e) => {
          if (group) {
            add(Array.from(e.currentTarget.files ?? []));
            e.currentTarget.value = "";
            return;
          }
          const input = e.currentTarget,
            selected = input.files?.[0];
          input.value = "";
          if (!selected) return;
          loading(true);
          warn("");
          try {
            const photos = await importPhotos([selected]);
            if (input.isConnected) replace(photos[0]);
            else discardPhotos(photos);
          } catch {
            warn("Couldn’t import this image. Try a JPEG, PNG or GIF.");
          } finally {
            loading(false);
          }
        }}
      />
      {error && <p role="alert">{error}</p>}
      <input
        className="replace-search"
        type="search"
        aria-label="Search for a replacement"
        placeholder="Search albums, artists or saved photos"
        value={query}
        onChange={(e) => type(e.target.value)}
      />
      <small>{term ? "Search results" : "Your selection"}</small>
      <div className="replace-results" key={term}>
        {[...pool.values()].slice(0, 60).map((item) => (
          <button
            key={item.id}
            disabled={busy || !remaining}
            title={(group ? "Choose " : "Replace this tile with ") + item.title}
            onClick={() => {
              if (group) {
                enqueue([...queue, item]);
                warn("");
              } else replace(item);
            }}
          >
            <img src={art(item)} loading="lazy" alt="" />
            <div className="truncate">
              {item.title}
              <p className="truncate">{item.artist}</p>
            </div>
          </button>
        ))}
      </div>
      <p role="status">
        {(busy || status.endsWith("…")) && (
          <span className="spinner" aria-hidden="true" />
        )}
        {status ||
          (!pool.size
            ? term
              ? "No matches. Try another name."
              : "Search for an album or upload an image."
            : "")}
      </p>
    </div>
  );
}

export function BatchReplace({
  items,
  indices,
  blocked,
  replace,
  close,
}: {
  items: Album[];
  indices: number[];
  blocked: string[];
  replace: (images: Album[]) => void;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} aria-label="Replace selected tiles" onCancel={close}>
      <Replace
        items={items}
        group={{ indices, blocked, apply: replace }}
        replace={(image) => replace([image])}
        back={close}
      />
    </dialog>
  );
}
