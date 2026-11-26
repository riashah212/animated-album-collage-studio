import { Monitor, RectangleHorizontal, RectangleVertical } from "lucide-react";
import { useState } from "react";
import { suggestGrid, type Dimensions } from "./display";
import type { Settings } from "./wall";

const presets = [
  { label: "Desktop · 16:9", width: 1920, height: 1080 },
  { label: "Laptop · 16:10", width: 1920, height: 1200 },
  { label: "Phone · 9:16", width: 1080, height: 1920 },
  { label: "Phone · 9:19.5", width: 1170, height: 2535 },
  { label: "Tablet · 4:3", width: 2048, height: 1536 },
  { label: "Tablet · 3:4", width: 1536, height: 2048 },
  { label: "Ultrawide · 21:9", width: 3360, height: 1440 },
  { label: "Super ultrawide · 32:9", width: 5120, height: 1440 },
  { label: "Social · Square · 1:1", width: 1080, height: 1080 },
  { label: "Social · Portrait · 4:5", width: 1080, height: 1350 },
  { label: "Social · Story / Reel · 9:16", width: 1080, height: 1920 },
  { label: "Social · Landscape · 1.91:1", width: 1200, height: 628 },
];
export function DisplayControls({
  screen,
  settings: s,
  change,
  single,
}: {
  screen: Dimensions;
  settings: Settings;
  change: (s: Settings) => void;
  single: boolean;
}) {
  const custom = s.displayMode === "custom";
  const target = custom && s.target ? s.target : screen;
  const [draft, setDraft] = useState({
    width: String(target.width),
    height: String(target.height),
  });
  const preset = presets.find(
    (p) =>
      p.label === s.preset &&
      p.width === target.width &&
      p.height === target.height,
  );
  function apply(width: number, height: number, label?: string) {
    setDraft({ width: String(width), height: String(height) });
    change({
      ...s,
      displayMode: "custom",
      preset: label,
      target: { width, height },
      ...suggestGrid(width, height),
    });
  }
  const grid = suggestGrid(target.width, target.height);
  const width = Number(draft.width),
    height = Number(draft.height);
  const valid =
    [width, height].every(
      (n) => Number.isInteger(n) && n >= 100 && n <= 32768,
    ) && Math.max(width / height, height / width) <= 8;
  const pending =
    custom && valid && (target.width !== width || target.height !== height);
  const fromWidth = pending ? width : target.width,
    fromHeight = pending ? height : target.height;
  const orientation = fromWidth > fromHeight ? "Portrait" : "Landscape";
  return (
    <div className="display-settings">
      <div className="display-head">
        <div>
          <strong>
            <Monitor />
            Display
          </strong>
          <p>
            Detected screen: {screen.width} × {screen.height} CSS px
            {custom &&
              (target.width !== screen.width ||
                target.height !== screen.height) && (
                <>
                  <br />
                  Custom target: {target.width} × {target.height} px
                </>
              )}
            {!single &&
              !custom &&
              " · " + grid.cols + " × " + grid.rows + " grid"}
          </p>
        </div>
        <div className="fit-options" role="group" aria-label="Display mode">
          <button
            aria-label="Auto display"
            aria-pressed={!custom}
            title="Follow this screen and choose a grid automatically"
            onClick={() => change({ ...s, displayMode: "auto" })}
          >
            Auto
          </button>
          <button
            aria-label="Custom display"
            aria-pressed={custom}
            title="Choose your own dimensions and grid"
            onClick={() => {
              if (custom) return;
              const size = s.target || screen;
              setDraft({
                width: String(size.width),
                height: String(size.height),
              });
              change({
                ...s,
                displayMode: "custom",
                target: size,
                ...(!s.target ? grid : {}),
              });
            }}
          >
            Custom
          </button>
        </div>
      </div>
      <div className="preset-row">
        <label>
          Aspect ratio preset
          <select
            aria-label="Aspect ratio preset"
            title="Choose a canvas for another screen or social post"
            value={!custom ? "auto" : (preset?.label ?? "custom")}
            onChange={(e) => {
              const value = e.target.value;
              if (value === "auto") {
                change({ ...s, displayMode: "auto" });
                return;
              }
              const p = presets.find((p) => p.label === value);
              if (p) apply(p.width, p.height, p.label);
              else {
                setDraft({
                  width: String(target.width),
                  height: String(target.height),
                });
                change({
                  ...s,
                  displayMode: "custom",
                  preset: undefined,
                  target,
                  ...(!custom ? grid : {}),
                });
              }
            }}
          >
            <option value="auto">
              Auto · This screen ({screen.width} × {screen.height})
            </option>
            {presets.map((p) => (
              <option key={p.label} value={p.label}>
                {p.label} · {p.width} × {p.height}
              </option>
            ))}
            <option value="custom">Custom dimensions</option>
          </select>
        </label>
        {fromWidth !== fromHeight && (
          <button
            className="upload orientation"
            title={`Switch the canvas to ${orientation.toLowerCase()} (${fromHeight} × ${fromWidth} px). Your images stay upright.`}
            disabled={custom && !valid}
            onClick={() => {
              const width = fromHeight,
                height = fromWidth;
              setDraft({ width: String(width), height: String(height) });
              change({
                ...s,
                displayMode: "custom",
                target: { width, height },
                preset: presets.find(
                  (p) => p.width === width && p.height === height,
                )?.label,
                ...(pending
                  ? suggestGrid(width, height)
                  : {
                      cols: custom ? s.rows : grid.rows,
                      rows: custom ? s.cols : grid.cols,
                    }),
              });
            }}
          >
            {orientation === "Portrait" ? (
              <RectangleVertical />
            ) : (
              <RectangleHorizontal />
            )}
            <div>
              Switch to {orientation}
              <div className="orientation-size">
                {fromHeight} × {fromWidth} px
              </div>
            </div>
          </button>
        )}
      </div>
      {custom && (
        <form
          className="dimensions"
          onSubmit={(e) => {
            e.preventDefault();
            if (valid)
              apply(
                width,
                height,
                preset?.width === width && preset.height === height
                  ? preset.label
                  : undefined,
              );
          }}
        >
          <label>
            Width
            <input
              type="number"
              min={100}
              max={32768}
              required
              value={draft.width}
              onChange={(e) => setDraft({ ...draft, width: e.target.value })}
            />
          </label>
          <label>
            Height
            <input
              type="number"
              min={100}
              max={32768}
              required
              value={draft.height}
              onChange={(e) => setDraft({ ...draft, height: e.target.value })}
            />
          </label>
          <button
            disabled={!pending}
            title="Update the preview and suggest a grid for this size"
          >
            Apply size
          </button>
          <p>
            {valid
              ? "Preview and media exports use this shape. HTML fills the screen it’s opened on."
              : "Use 100–32,768 px per side and a ratio no wider or taller than 8:1."}
          </p>
        </form>
      )}
    </div>
  );
}
