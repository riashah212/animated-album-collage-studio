import { Generate, type MixProps } from "./Generate";
import { PhotoTools, PhotoLink } from "./PhotoTools";
import { isPhoto } from "./photos";
import { startDrag, endDrag } from "./Arrange";
import { useState, useEffect, useMemo, useRef } from "react";
import { Search, Plus, X, Disc3 } from "lucide-react";
import { search, matches, seed } from "./music";
import { art, type Album } from "./wall";
export function Library({
  retryArt,
  editing,
  cells,
  uniqueMix,
  layout,
  applyMix,
  albums,
  change,
}: MixProps & {
  retryArt: number;
  editing: boolean;
  change: (a: Album[]) => void;
}) {
  const [query, setQuery] = useState(""),
    [discover, setDiscover] = useState(false),
    [remote, setRemote] = useState<Album[]>([]),
    [status, setStatus] = useState("");
  const q = query.trim();
  const artists = [
    ...new Set(albums.filter((a) => !isPhoto(a)).map((a) => a.artist)),
  ];
  const [artistIndex, pick] = useState(0);
  const chosen = artists[artistIndex % artists.length];
  const list = useRef<HTMLDivElement>(null);
  const [retry, refresh] = useState(0);
  const term = q || (discover ? chosen : "");
  useEffect(() => {
    list.current?.scrollTo(0, 0);
    setRemote([]);
    setStatus("");
    if (!term) return;
    const controller = new AbortController();
    setStatus(q ? "Searching…" : "Finding more music…");
    const timer = setTimeout(
      () =>
        search(term, !q, controller.signal)
          .then((rows) => {
            if (!controller.signal.aborted) {
              setRemote(rows);
              setStatus("");
            }
          })
          .catch((e) => {
            if (!controller.signal.aborted)
              setStatus(
                e instanceof TypeError
                  ? "Check your connection and try again."
                  : e.message,
              );
          }),
      q ? 200 : 50,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [term, q, retry]);
  const browsing = !!q || discover;
  const selected = new Set(albums.map((a) => a.id));
  const rows = useMemo<Album[]>(() => {
    if (!browsing) return albums;
    const local = matches(q, artists, albums);
    const pool = new Map([...local, ...remote].map((a) => [a.id, a]));
    if (q) return [...pool.values()];
    const picks = [...pool.values()]
      .filter((a) => !selected.has(a.id) && !isPhoto(a))
      .sort(
        (a, b) => Number(b.artist === chosen) - Number(a.artist === chosen),
      );
    if (picks.length) return picks.slice(0, 48);
    return seed.filter((a) => !selected.has(a.id));
  }, [albums, q, chosen, browsing, remote]);
  const fallback =
    discover && !q && !rows.some((a) => artists.includes(a.artist));
  return (
    <aside id="library" className="panel flex flex-col">
      <div className="library-heading">
        <h2>Library</h2>
        <PhotoTools
          hasItems={!!albums.length}
          add={(photos, replace) => {
            change(replace ? photos : [...photos, ...albums]);
            setQuery("");
            setDiscover(false);
            list.current?.scrollTo(0, 0);
          }}
        />
      </div>
      <label className="search flex items-center gap-3">
        <Search size={17} />
        <input
          maxLength={100}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search artists or albums"
          aria-label="Search artists or albums"
        />
        {q && (
          <button
            title="Clear search"
            aria-label="Clear search"
            onClick={() => setQuery("")}
          >
            <X size={16} />
          </button>
        )}
      </label>
      <Generate
        albums={albums}
        layout={layout}
        cells={cells}
        uniqueMix={uniqueMix}
        applyMix={(items, order, unique) => {
          setQuery("");
          setDiscover(false);
          list.current?.scrollTo(0, 0);
          applyMix(items, order, unique);
        }}
      />
      <div className="tabs flex">
        <button
          title="Show selected albums and photos"
          className={!discover && !q ? "active" : ""}
          onClick={() => {
            setQuery("");
            setDiscover(false);
          }}
        >
          Selected <small>{albums.length}</small>
        </button>
        <button
          title="Find more albums by your selected artists"
          className={discover && !q ? "active" : ""}
          onClick={() => {
            setQuery("");
            setDiscover(true);
            if (discover) refresh(retry + 1);
          }}
        >
          For you
        </button>
      </div>
      <div ref={list} className="list flex-1 overflow-auto">
        {q && <p className="eyebrow">Search results</p>}
        {discover && !q && artists.length > 1 && (
          <button
            title="Get recommendations for the next selected artist"
            className="mb-2 w-full rounded-lg bg-[#392a2d] p-2 text-pink-200"
            onClick={() => pick(artistIndex + 1)}
          >
            {chosen} · Next artist →
          </button>
        )}
        {fallback && rows.length > 0 && (
          <p className="eyebrow">Starter picks</p>
        )}
        {rows.map((a) => (
          <div
            draggable={editing}
            title={
              editing
                ? "Drag onto the preview to place this item"
                : "Choose Edit to drag this item onto the grid"
            }
            onDragStart={(e) => startDrag(e, { type: "album", album: a })}
            onDragEnd={endDrag}
            className="row flex items-center gap-3"
            key={a.id}
          >
            <div className="thumb">
              <Disc3 size={19} />
              <img
                draggable={false}
                key={retryArt + ":" + retry}
                onLoad={(e) => (e.currentTarget.hidden = false)}
                src={art(a) || undefined}
                decoding="async"
                loading="lazy"
                alt=""
                onError={(e) => (e.currentTarget.hidden = true)}
              />
            </div>
            <div className="min-w-0 flex-1">
              <strong className="block truncate">{a.title}</strong>
              <p className="truncate">
                {isPhoto(a) ? a.link || "Photo · No link" : a.artist}
              </p>
            </div>
            {isPhoto(a) && (
              <PhotoLink
                item={a}
                save={(link) =>
                  change(
                    albums.map((item) =>
                      item.id === a.id ? { ...item, link } : item,
                    ),
                  )
                }
              />
            )}
            <button
              title={
                (selected.has(a.id) ? "Remove " : "Add ") +
                a.title +
                " — " +
                a.artist
              }
              aria-label={(!selected.has(a.id) ? "Add " : "Remove ") + a.title}
              onClick={() =>
                change(
                  !selected.has(a.id)
                    ? [a, ...albums]
                    : albums.filter((b) => b.id !== a.id),
                )
              }
            >
              {!selected.has(a.id) ? <Plus size={17} /> : <X size={16} />}
            </button>
          </div>
        ))}
        <p role="status">
          {status.endsWith("…") && (
            <span className="spinner" aria-hidden="true" />
          )}
          {status ||
            (!rows.length
              ? q
                ? "No more matches."
                : discover
                  ? "No new picks. Try another artist or add an album."
                  : "Search for music or add photos."
              : "")}
        </p>
        {status && !status.endsWith("…") && (
          <button
            className="retry"
            title="Try loading again"
            onClick={() => refresh(retry + 1)}
          >
            Try again
          </button>
        )}
      </div>
    </aside>
  );
}
