import { createRoot } from "react-dom/client";
import "@fontsource-variable/dm-sans";
import "@fontsource/dm-serif-display";
import "./style.css";
import { useState, useEffect, useRef } from "react";
import seed from "./seed.json";
import { art, type Album } from "./wall";
import "./wall.css";
import { matches, search } from "./music";
import { Generate } from "./Generate";
import { mount, prepare, effects, type Settings } from "./wall";
import { Direction, Layout } from "./Extras";
import { useDisplay, suggestGrid } from "./display";
import { DisplayControls } from "./DisplayControls";
import { Arrange } from "./Arrange";
import { PhotoTools } from "./PhotoTools";
import { importPhotos } from "./photos";
import { Library } from "./Library";
import { Theme } from "./Theme";
import { ImageEditor } from "./Design";

function Studio() {
  const [albums, change] = useState<Album[]>(seed.slice(0, 15));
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
  const [s, set] = useState(defaults);
  const [editing, edit] = useState(false);
  const wall = useRef<HTMLDivElement>(null);
  const [paused, pause] = useState(false);
  useEffect(
    () => mount(wall.current!, albums.map(prepare), s, paused),
    [albums, s],
  );
  useEffect(() => {
    wall.current?.dispatchEvent(new Event("playback"));
  }, [paused, editing]);
  const screen = useDisplay();
  const target = s.displayMode === "custom" && s.target ? s.target : screen;
  const [error, report] = useState("");
  const [item, select] = useState<Album>();
  return (
    <>
      {" "}
      <header>
        <div className="wrap">
          <h1>
            Animated Album <span>Collage Studio</span>
          </h1>
        </div>
      </header>
      <div className="wrap">
        <Theme />
        <button onClick={() => edit(!editing)}>
          {editing ? "Preview" : "Edit"}
        </button>
        <Arrange
          editing={editing}
          wall={wall}
          albums={albums}
          chosen={[]}
          files={(files, index) =>
            void importPhotos(files)
              .then((rows) =>
                change([
                  ...albums.slice(0, index),
                  ...rows,
                  ...albums.slice(index),
                ]),
              )
              .catch(() => report("Unable to import photos"))
          }
          settings={s}
          apply={(items, layout) => {
            change(items);
            set({ ...s, layout });
          }}
        >
          <div
            className="wall"
            style={{
              aspectRatio: target.width / target.height,
              position: "relative",
            }}
            ref={wall}
            onClick={(e) => {
              if (editing) {
                const i = (e.target as Element).closest<HTMLElement>(
                  "[data-album]",
                )?.dataset.album;
                if (i) select(albums[Number(i)]);
              }
            }}
            data-editing={editing}
            data-paused={editing || paused}
          />
        </Arrange>
        {!editing && (
          <button onClick={() => pause(!paused)}>
            {paused ? "Play" : "Pause"}
          </button>
        )}
        <select
          aria-label="Animation effect"
          value={s.effect}
          onChange={(e) =>
            set({ ...s, effect: e.target.value as Settings["effect"] })
          }
        >
          {effects.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <Direction s={s} set={set} />
        <label>
          Speed
          <input
            type="range"
            min="2"
            max="30"
            value={s.speed}
            onChange={(e) => set({ ...s, speed: e.target.valueAsNumber })}
          />
        </label>
        <label>
          <input
            type="checkbox"
            checked={s.eco}
            onChange={() => set({ ...s, eco: !s.eco })}
          />
          Battery saver
        </label>
        <DisplayControls
          settings={s}
          change={set}
          screen={screen}
          single={false}
        />
        <button
          onClick={() =>
            set({ ...s, ...suggestGrid(target.width, target.height) })
          }
        >
          Match screen
        </button>
        <Layout s={s} set={set} />
        {(["cols", "rows"] as const).map((key) => (
          <label key={key}>
            {key}
            <input
              type="range"
              min="1"
              max="12"
              value={s[key]}
              onChange={(e) =>
                set({ ...s, [key]: e.target.valueAsNumber, layout: undefined })
              }
            />
          </label>
        ))}
        <p role="status">{error}</p>
        <Library
          editing={editing}
          albums={albums}
          change={change}
          retryArt={0}
          cells={s.cols * s.rows}
          applyMix={(items, layout, uniqueMix) => {
            change(items);
            set({ ...s, layout, uniqueMix });
          }}
        />
        {item && (
          <ImageEditor
            item={item}
            items={albums}
            sizing={s.sizing}
            ratio={(target.width * s.rows) / (target.height * s.cols)}
            close={() => select(undefined)}
            remove={() => {
              change(albums.filter((a) => a !== item));
              select(undefined);
            }}
            save={(updated) => {
              change(albums.map((a) => (a === item ? updated : a)));
              select(undefined);
            }}
            replace={(next) => {
              change(albums.map((a) => (a === item ? next : a)));
              select(undefined);
            }}
          />
        )}
      </div>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<Studio />);
