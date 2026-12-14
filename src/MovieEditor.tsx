import type { Bounds, MovieOptions } from "./scenes";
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
