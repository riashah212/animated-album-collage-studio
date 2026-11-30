import { GripHorizontal } from "lucide-react";
import { useRef, type DragEvent, type ReactNode, type RefObject } from "react";
import type { Album, Settings } from "./wall";

type Drag =
  { type: "column" | "tile"; from: number } | { type: "album"; album: Album };
let drag: Drag | null = null;
export function startDrag(e: DragEvent, item: Drag) {
  drag = item;
  e.dataTransfer.effectAllowed = "move";
  e.dataTransfer.setData(
    "text/plain",
    item.type === "album" ? item.album.title : String(item.from + 1),
  );
}
export function endDrag() {
  drag = null;
}

export function Arrange({
  editing,
  chosen,
  files,
  children,
  wall,
  albums,
  settings: s,
  apply,
}: {
  editing: boolean;
  chosen: number[];
  files: (files: File[], target: number) => void;
  children: ReactNode;
  wall: RefObject<HTMLDivElement | null>;
  albums: Album[];
  settings: Settings;
  apply: (albums: Album[], layout: string[]) => void;
}) {
  const frame = useRef<HTMLDivElement>(null);
  function highlight(index = -1) {
    frame.current
      ?.querySelectorAll(".drop-target")
      .forEach((n) => n.classList.remove("drop-target"));
    if (index < 0) return;
    const slots = wall.current?.querySelectorAll<HTMLElement>(
      ":scope > [data-slot]",
    );
    slots?.forEach((box, i) => {
      if (drag?.type === "column" ? i % s.cols === index % s.cols : i === index)
        box.classList.add("drop-target");
    });
  }
  function indexOf(e: DragEvent) {
    const target = (e.target as HTMLElement).closest<HTMLElement>(
      "[data-slot],[data-column]",
    );
    return Number(target?.dataset.slot ?? target?.dataset.column ?? 0);
  }
  function drop(e: DragEvent) {
    if (e.dataTransfer.files.length) {
      e.preventDefault();
      highlight();
      files(Array.from(e.dataTransfer.files), indexOf(e));
      return;
    }
    if (!editing || !drag || !wall.current) return;
    e.preventDefault();
    const target = indexOf(e);
    const current = Array.from(
      wall.current.querySelectorAll<HTMLElement>(":scope > [data-slot]"),
      (b) => albums[Number(b.dataset.album)]?.id ?? "",
    );
    const updated = [...albums];
    if (
      drag.type === "tile" &&
      chosen.includes(drag.from) &&
      chosen.length > 1
    ) {
      const shift = target - drag.from,
        copy = [...current];
      const dest = chosen.map(
        (i) => (i + shift + current.length) % current.length,
      );
      const uncovered = chosen.filter((i) => !dest.includes(i));
      const displaced = dest.filter((i) => !chosen.includes(i));
      dest.forEach((n, i) => (current[n] = copy[chosen[i]]));
      uncovered.forEach((n, i) => (current[n] = copy[displaced[i]]));
    } else if (drag.type === "column") {
      const to = target % s.cols;
      for (let row = 0; row < s.rows; row++) {
        const offset = row * s.cols;
        const [id] = current.splice(offset + drag.from, 1);
        current.splice(offset + to, 0, id);
      }
    } else {
      let from: number;
      if (drag.type === "album") {
        const album = drag.album;
        from = current.indexOf(album.id);
        if (!updated.some((a) => a.id === album.id)) updated.push(album);
        if (from < 0) current[target] = album.id;
      } else from = drag.from;
      if (from >= 0 && e.shiftKey) current[target] = current[from];
      else if (from >= 0)
        [current[from], current[target]] = [current[target], current[from]];
    }
    highlight();
    endDrag();
    apply(updated, current);
  }
  return (
    <div
      className="arrange"
      ref={frame}
      style={{ width: "100%", height: "100%" }}
      onDragStart={(e) => {
        const box = (e.target as HTMLElement).closest<HTMLElement>(
          "[data-slot]",
        );
        if (box) startDrag(e, { type: "tile", from: Number(box.dataset.slot) });
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
          highlight(indexOf(e));
          return;
        }
        if (editing && drag) {
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          highlight(indexOf(e));
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null))
          highlight();
      }}
      onDragEnd={() => {
        highlight();
        endDrag();
      }}
      onDrop={drop}
    >
      {children}
      {editing && !s.smart && albums.length > 0 && s.cols > 1 && (
        <div
          className="grips"
          style={{ gridTemplateColumns: "repeat(" + s.cols + ",1fr)" }}
        >
          {Array.from({ length: s.cols }, (_, i) => (
            <span
              key={i}
              draggable
              data-column={i}
              title={"Drag column " + (i + 1) + " to a new position"}
              onDragStart={(e) => startDrag(e, { type: "column", from: i })}
            >
              <GripHorizontal size={16} />
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
