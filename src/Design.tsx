import { Transform } from "./Extras";
import { Replace } from "./Replace";
import { Background } from "./Theme";
import { Framing } from "./Framing";
import { useEffect, useRef, useState } from "react";
import { art, spotifyAlbumId, type Album, type Settings } from "./wall";

export function ImageEditor({
  movie = false,
  blocked,
  item,
  items,
  replace,
  ratio,
  sizing,
  save,
  remove,
  close,
}: {
  movie?: boolean;
  blocked?: string[];
  item: Album;
  items: Album[];
  replace: (image: Album) => void;
  ratio: number;
  sizing: Settings["sizing"];
  save: (item: Album) => void;
  remove: () => void;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [replacing, showReplace] = useState(!item.id);
  const [draft, edit] = useState(item);
  const album = !movie && !item.id.startsWith("photo:");
  const known = spotifyAlbumId({ ...item, spotifyId: undefined });
  const [link, setLink] = useState(
    album && item.spotifyId && spotifyAlbumId(item) === item.spotifyId
      ? "https://open.spotify.com/album/" + item.spotifyId
      : "",
  );
  const spotifyId = link
    .trim()
    .match(
      /^(?:https:\/\/open\.spotify\.com\/(?:intl-[a-zA-Z-]+\/)?album\/|spotify:album:)([A-Za-z0-9]{22})\/?(?:[?#].*)?$/,
    )?.[1];
  const invalid = !!link.trim() && !spotifyId;
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label="Edit image"
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      {replacing ? (
        <Replace
          items={items}
          current={item}
          blocked={blocked}
          replace={replace}
          back={() => (item.id ? showReplace(false) : close())}
        />
      ) : (
        <div className="image-editor">
          <div className="flex items-center gap-3">
            <img
              className="size-16 rounded-lg object-contain"
              style={{
                rotate: (draft.rotation ?? 0) + "deg",
                scale: draft.mirror ? "-1 1" : "1",
              }}
              src={art(item)}
              alt=""
            />
            <strong className="truncate">{item.title}</strong>
            <button
              className="upload ml-auto"
              title="Replace just this square with an album, photo or GIF"
              onClick={() => showReplace(true)}
            >
              Replace
            </button>
          </div>
          <div className="studio-tools">
            <Transform apply={(fn) => edit(fn(draft))} />
            <button
              title="Reset crop, zoom, rotation, mirror and fit for this image"
              onClick={() =>
                edit({
                  ...draft,
                  rotation: undefined,
                  mirror: undefined,
                  position: undefined,
                  focus: undefined,
                  zoom: undefined,
                  fit: undefined,
                })
              }
            >
              Reset image
            </button>
          </div>
          <label>
            Image fit
            <select
              value={draft.fit ?? ""}
              onChange={(e) =>
                edit({
                  ...draft,
                  fit: (e.target.value as Album["fit"]) || undefined,
                })
              }
            >
              <option value="">Use {movie ? "video" : "grid"} setting</option>
              <option value="fill">Fill · crop edges</option>
              <option value="fit">Fit · show entire image</option>
            </select>
          </label>
          {(draft.fit ?? sizing) !== "fit" && (
            <Framing image={draft} ratio={ratio} change={edit} />
          )}
          {album && (
            <details open={!known || !!item.spotifyId}>
              <summary className="cursor-pointer text-sm">
                {known || spotifyId
                  ? "Spotify · Direct album"
                  : "Spotify · Add album link"}
              </summary>
              <label className="block mt-2">
                Spotify album link
                <input
                  className="block w-full"
                  type="text"
                  value={link}
                  onChange={(e) => setLink(e.target.value)}
                  aria-invalid={invalid}
                  placeholder={
                    known
                      ? "https://open.spotify.com/album/" + known
                      : "Paste Spotify album link"
                  }
                />
              </label>
              <p role={invalid ? "alert" : undefined}>
                {invalid
                  ? "Use an album link, not a track or playlist."
                  : "In Spotify, open the album and choose Share → Copy album link. Clear to restore the default."}
              </p>
            </details>
          )}
          <p>
            {movie
              ? "Changes affect only this video tile. Your original image stays unchanged."
              : "Replace changes just this tile. Cropping and deleting affect all copies, not your original file."}
          </p>
          <div className="flex items-center gap-4">
            <button
              className="mr-auto text-pink-300"
              title={
                movie
                  ? "Remove this tile from the video"
                  : "Remove all copies from this wallpaper"
              }
              onClick={remove}
            >
              Delete
            </button>
            <button title="Discard framing changes" onClick={close}>
              Cancel
            </button>
            <button
              className="export"
              title="Apply framing to this image"
              disabled={invalid}
              onClick={() => save(album ? { ...draft, spotifyId } : draft)}
            >
              Apply
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}

export function Appearance({
  wall,
  s,
  set,
}: {
  wall: React.RefObject<HTMLDivElement | null>;
  s: Settings;
  set: (s: Settings) => void;
}) {
  return (
    <details className="appearance">
      <summary>Spacing, corners & background</summary>
      <div>
        {(["gap", "radius"] as const).map((key) => {
          const value = s[key] ?? (key === "gap" ? 1 : 0);
          return (
            <label key={key}>
              {key === "gap" ? "Spacing" : "Corners"} · {value}px
              <input
                type="range"
                aria-label={key === "gap" ? "Spacing" : "Corners"}
                min="0"
                max={key === "gap" ? 24 : 60}
                value={value}
                onChange={(e) => set({ ...s, [key]: e.target.valueAsNumber })}
              />
            </label>
          );
        })}
        <Background
          wall={wall}
          color={s.background ?? "#24191a"}
          change={(background) => set({ ...s, background })}
        />{" "}
        <button
          title="Reset spacing, corners and background only"
          onClick={() =>
            set({ ...s, gap: 1, radius: 0, background: "#24191a" })
          }
        >
          Reset style
        </button>
      </div>
    </details>
  );
}
