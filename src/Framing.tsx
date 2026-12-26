import { axes, framing } from "./geometry";
import { useRef, useState } from "react";
import { art, type Album } from "./wall";

const clamp = (n: number) => Math.max(0, Math.min(100, n));
export function Framing({
  image,
  ratio,
  change,
}: {
  image: Album;
  ratio: number;
  change: (a: Album) => void;
}) {
  const large = art(image, 500);
  const thumbnail = art(image, 250);
  const [failed, setFailed] = useState("");
  const source = failed === large ? thumbnail : large;
  const [loaded, setLoaded] = useState("");
  const unavailable = !source || failed === thumbnail;
  const drag = useRef<{
    x: number;
    y: number;
    dx: number;
    dy: number;
    left: number;
    top: number;
  } | null>(null);
  const zoom = image.zoom ?? 1;
  const legacy: Record<string, number[]> = {
    top: [50, 0],
    bottom: [50, 100],
    left: [0, 50],
    right: [100, 50],
  };
  const [x, y] = image.position ?? legacy[image.focus ?? ""] ?? [50, 50];
  function move(left: number, top: number) {
    change({ ...image, position: [clamp(left), clamp(top)], focus: undefined });
  }
  return (
    <div className="framing">
      <div
        className="crop"
        style={{
          aspectRatio: ratio,
          width: "min(100%, " + ratio * 210 + "px)",
        }}
        tabIndex={0}
        aria-label="Reposition image with arrow keys"
        onKeyDown={(e) => {
          const step = e.shiftKey ? 10 : 2;
          const offsets: Record<string, number[]> = {
            ArrowLeft: [step, 0],
            ArrowRight: [-step, 0],
            ArrowUp: [0, step],
            ArrowDown: [0, -step],
          };
          const delta = offsets[e.key];
          if (delta) {
            e.preventDefault();
            const [dx, dy] = axes(image, delta[0], delta[1], true);
            move(x + dx, y + dy);
          }
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          const frame = e.currentTarget,
            img = frame.querySelector("img")!;
          if (!img?.naturalWidth) return;
          const rect = frame.getBoundingClientRect();
          const side = (image.rotation ?? 0) % 180 !== 0;
          const width = side ? rect.height : rect.width,
            height = side ? rect.width : rect.height;
          const scale =
            Math.max(width / img.naturalWidth, height / img.naturalHeight) *
            zoom;
          drag.current = {
            x: e.clientX,
            y: e.clientY,
            dx: img.naturalWidth * scale - width,
            dy: img.naturalHeight * scale - height,
            left: x,
            top: y,
          };
          frame.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const [mx, my] = axes(image, e.clientX - d.x, e.clientY - d.y, true);
          move(
            d.dx > 0.5 ? d.left - (mx * 100) / d.dx : d.left,
            d.dy > 0.5 ? d.top - (my * 100) / d.dy : d.top,
          );
        }}
        onLostPointerCapture={() => (drag.current = null)}
      >
        {(unavailable || loaded !== source) && (
          <span
            className="absolute inset-0 grid place-items-center text-center text-sm text-white"
            role="status"
          >
            {!unavailable && <span className="spinner" aria-hidden="true" />}
            {unavailable ? "Preview unavailable" : "Loading preview…"}
          </span>
        )}
        {!unavailable && (
          <img
            key={source}
            src={source}
            onLoad={() => setLoaded(source)}
            onError={() => setFailed(source)}
            alt={image.title}
            draggable={false}
            style={framing(image)}
          />
        )}
      </div>
      <p>Drag to reposition. Zoom in for more room to move.</p>
      <div className="flex items-center gap-3">
        Zoom
        <input
          type="range"
          aria-label="Zoom"
          min="100"
          max="300"
          value={Math.round(zoom * 100)}
          onChange={(e) =>
            change({
              ...image,
              position: [x, y],
              zoom: e.target.valueAsNumber / 100,
            })
          }
        />
        {Math.round(zoom * 100)}%
        <button
          title="Center image and reset zoom"
          onClick={() =>
            change({
              ...image,
              position: undefined,
              focus: undefined,
              zoom: undefined,
            })
          }
        >
          Reset crop
        </button>
      </div>
    </div>
  );
}
