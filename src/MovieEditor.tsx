import { useMemo, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ImageEditor } from "./Design";
import { Transform } from "./Extras";
import { BatchReplace } from "./Replace";
import type { Album } from "./wall";
import type { Bounds, MovieOptions } from "./scenes";

type Props = {
  pages: Album[][];
  page: number;
  library: Album[];
  boxes: Bounds[];
  visible: boolean;
  ratio: number;
  options: MovieOptions;
  children: ReactNode;
  go: (page: number) => void;
  update: (all: Album[], focus: number) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
};
export function MovieEditor({
  pages,
  page,
  library,
  boxes,
  visible,
  ratio,
  children,
  options,
  go,
  update,
  undo,
  redo,
  canUndo,
  canRedo,
}: Props) {
  const [chosen, select] = useState<number[]>([]);
  const [editing, open] = useState<number | null>(null);
  const [replacing, replace] = useState(false);
  const [multi, batch] = useState(false);
  const drag = useRef<number | null>(null);
  const all = useMemo(() => pages.flat(), [pages]);
  const offset = pages.slice(0, page).reduce((n, p) => n + p.length, 0);
  const current = pages[page] ?? [];
  const target = editing === null ? undefined : current[editing];
  const selected = chosen.map((i) => offset + i);
  useEffect(() => {
    select([]);
    open(null);
    replace(false);
    batch(false);
  }, [page, visible, pages]);
  function apply(next: Album[], index = offset) {
    update(next, index);
    select([]);
    open(null);
    replace(false);
  }
  function remove(indices: number[]) {
    apply(all.filter((_, i) => !indices.includes(i)));
  }
  function substitute(indices: number[], images: Album[]) {
    const next = all.slice();
    indices.forEach((i, j) => (next[i] = images[j]));
    apply(next);
  }
  function moveTo(index: number) {
    const moved = all.filter((_, i) => selected.includes(i));
    const rest = all.filter((_, i) => !selected.includes(i));
    const pos = Math.max(0, Math.min(rest.length, index));
    rest.splice(pos, 0, ...moved);
    apply(rest, pos);
  }
  function swap(from: number, to: number, copy: boolean) {
    if (from === to) return;
    const next = all.slice();
    if (copy) next.splice(to, 0, all[from]);
    else if (selected.includes(from) && selected.length > 1) {
      moveTo(to);
      return;
    } else [next[from], next[to]] = [next[to], next[from]];
    apply(next, to);
  }
  function toggle(i: number) {
    select((prev) =>
      prev.includes(i) ? prev.filter((n) => n !== i) : [...prev, i],
    );
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        !visible ||
        editing !== null ||
        replacing ||
        (e.target as Element).matches("input,select,textarea")
      )
        return;
      if (e.ctrlKey || e.metaKey) {
        const k = e.key.toLowerCase();
        if (k === "z" || k === "y") {
          e.preventDefault();
          if (e.shiftKey || k === "y") redo();
          else undo();
        }
        if (k === "a") {
          e.preventDefault();
          select(current.map((_, i) => i));
          batch(true);
        }
      }
      if (chosen.length && (e.key === "Backspace" || e.key === "Delete")) {
        e.preventDefault();
        remove(selected);
      }
      if (e.key === "Escape" && (multi || chosen.length)) {
        e.preventDefault();
        select([]);
        batch(false);
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const b = editing === null ? undefined : boxes[editing];
  return (
    <>
      <div
        className="movie-frame"
        style={{ aspectRatio: ratio, width: "min(100%, " + ratio * 42 + "vh)" }}
      >
        {children}
        {visible &&
          boxes.length === current.length &&
          boxes.map((box, i) => (
            <button
              key={i}
              data-clip={offset + i}
              className="clip-hit"
              draggable
              aria-label={"Edit tile " + (i + 1) + ": " + current[i].title}
              title={
                current[i].title +
                " · Click to crop or rotate, drag to swap, Shift-click to select"
              }
              aria-pressed={chosen.includes(i)}
              style={{
                left: box.x * 100 + "%",
                top: box.y * 100 + "%",
                width: box.width * 100 + "%",
                height: box.height * 100 + "%",
              }}
              onClick={(e) => {
                if (multi || e.shiftKey || e.metaKey || e.ctrlKey) {
                  batch(true);
                  toggle(i);
                } else open(i);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                if (e.ctrlKey) {
                  batch(true);
                  toggle(i);
                } else open(i);
              }}
              onDragStart={(e) => {
                drag.current = offset + i;
                e.dataTransfer.setData("text/plain", current[i].title);
                e.dataTransfer.effectAllowed = "copyMove";
              }}
              onDragOver={(e) => {
                if (drag.current !== null) e.preventDefault();
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (drag.current !== null)
                  swap(drag.current, offset + i, e.shiftKey);
                drag.current = null;
              }}
              onDragEnd={() => (drag.current = null)}
            />
          ))}
      </div>
      {visible && (
        <>
          <div className="scene-nav">
            <button
              title="Previous scene"
              disabled={!page}
              onClick={() => go(page - 1)}
            >
              ←
            </button>
            <label>
              Scene
              <select
                aria-label="Current scene"
                value={page}
                onChange={(e) => go(+e.target.value)}
              >
                {pages.map((_, i) => (
                  <option key={i} value={i}>
                    {i + 1} of {pages.length}
                  </option>
                ))}
              </select>
            </label>
            <button
              title="Next scene"
              disabled={page + 1 >= pages.length}
              onClick={() => go(page + 1)}
            >
              →
            </button>
            {pages.length > 1 && (
              <button
                title="Select every tile in this scene to move, duplicate or replace it"
                onClick={() => {
                  select(current.map((_, i) => i));
                  batch(true);
                }}
              >
                Select scene
              </button>
            )}
            <button title="Undo video edit" disabled={!canUndo} onClick={undo}>
              Undo
            </button>
            <button title="Redo video edit" disabled={!canRedo} onClick={redo}>
              Redo
            </button>
          </div>
          <div className="scene-tools">
            <button
              title="Choose several images in this scene"
              aria-pressed={multi}
              onClick={() => {
                batch(!multi);
                select([]);
              }}
            >
              {multi ? "Done selecting" : "Select multiple"}
            </button>
            {chosen.length > 0 ? (
              <>
                <span>{chosen.length} selected</span>
                <Transform
                  apply={(fn) => {
                    update(
                      all.map((a, i) => (selected.includes(i) ? fn(a) : a)),
                      offset,
                    );
                  }}
                />
                <button
                  title="Edit framing for this tile"
                  disabled={chosen.length !== 1}
                  onClick={() => open(chosen[0])}
                >
                  Crop
                </button>
                <button
                  title="Choose replacement images in selection order"
                  onClick={() => replace(true)}
                >
                  Replace selected
                </button>
                <button
                  title="Make a copy of the selected tiles"
                  onClick={() => {
                    const next = all.slice();
                    next.splice(
                      Math.max(...selected) + 1,
                      0,
                      ...selected.map((i) => all[i]),
                    );
                    apply(next);
                  }}
                >
                  Duplicate
                </button>
                <button
                  title="Remove selected tiles from the video"
                  onClick={() => remove(selected)}
                >
                  Delete selected
                </button>
                <button
                  title="Move selection one position earlier"
                  disabled={Math.min(...selected) === 0}
                  onClick={() => moveTo(Math.min(...selected) - 1)}
                >
                  Earlier
                </button>
                <button
                  title="Move selection one position later"
                  disabled={Math.max(...selected) === all.length - 1}
                  onClick={() => moveTo(Math.min(...selected) + 1)}
                >
                  Later
                </button>
                {pages.length > 1 && (
                  <select
                    aria-label="Move selection to scene"
                    value=""
                    onChange={(e) =>
                      moveTo(
                        pages
                          .slice(0, +e.target.value)
                          .reduce((sum, p) => sum + p.length, 0),
                      )
                    }
                  >
                    <option disabled value="">
                      Move to scene…
                    </option>
                    {pages.map((_, i) => (
                      <option value={i} key={i}>
                        Scene {i + 1}
                      </option>
                    ))}
                  </select>
                )}
              </>
            ) : (
              <span>Click to edit · Drag to swap · Shift-drag to copy</span>
            )}
          </div>
        </>
      )}
      {target &&
        b &&
        editing !== null &&
        createPortal(
          <ImageEditor
            movie
            item={target}
            items={library}
            sizing={options.fit}
            ratio={(ratio * b.width) / b.height}
            close={() => open(null)}
            save={(a) => substitute([offset + editing], [a])}
            remove={() => remove([offset + editing])}
            replace={(a) => substitute([offset + editing], [a])}
          />,
          document.body,
        )}
      {replacing &&
        createPortal(
          <BatchReplace
            items={library}
            indices={selected}
            blocked={[]}
            close={() => replace(false)}
            replace={(a) => substitute(selected, a)}
          />,
          document.body,
        )}
    </>
  );
}

export function MovieStyle({
  options: o,
  change,
  background,
}: {
  options: MovieOptions;
  change: (o: Partial<MovieOptions>) => void;
  background: string;
}) {
  return (
    <details className="movie-style">
      <summary>Canvas, layout & motion</summary>
      <label>
        Video shape
        <select
          value={o.aspect}
          onChange={(e) => change({ aspect: +e.target.value })}
        >
          {[
            [0, "Match wallpaper"],
            [16 / 9, "Landscape · 16:9"],
            [9 / 16, "Vertical · 9:16"],
            [1, "Square · 1:1"],
            [4 / 5, "Portrait · 4:5"],
            [4 / 3, "Classic · 4:3"],
          ].map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Scene layout
        <select
          value={o.layout}
          onChange={(e) =>
            change({ layout: e.target.value === "grid" ? "grid" : "smart" })
          }
        >
          <option value="smart">Smart · adapt to photos</option>
          <option value="grid">Equal widths per row</option>
        </select>
      </label>
      <label>
        Default image fit
        <select
          value={o.fit}
          onChange={(e) =>
            change({ fit: e.target.value === "fit" ? "fit" : "fill" })
          }
        >
          <option value="fill">Fill · crop edges</option>
          <option value="fit">Fit · whole image</option>
        </select>
      </label>
      <label>
        Video spacing · {o.gap}
        <input
          type="range"
          min={0}
          max={24}
          value={o.gap}
          onChange={(e) => change({ gap: +e.target.value })}
        />
      </label>
      <label>
        Video corners · {o.radius}
        <input
          type="range"
          min={0}
          max={60}
          value={o.radius}
          onChange={(e) => change({ radius: +e.target.value })}
        />
      </label>
      <label>
        Video background
        <input
          type="color"
          value={o.color || background}
          onChange={(e) => change({ color: e.target.value })}
        />
      </label>
      <label>
        Scene motion
        <select
          value={o.motion ? "zoom" : "still"}
          onChange={(e) => change({ motion: e.target.value === "zoom" })}
        >
          <option value="still">Still hold · faster export</option>
          <option value="zoom">Gentle zoom · 24 fps</option>
        </select>
      </label>
      <button
        title="Reset video appearance without removing images"
        onClick={() =>
          change({
            gap: 2,
            radius: 0,
            color: "",
            layout: "smart",
            aspect: 0,
            fit: "fill",
            motion: false,
          })
        }
      >
        Reset video style
      </button>
    </details>
  );
}
