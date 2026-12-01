import { Moon, Sun } from "lucide-react";
import { useState, useEffect, useRef } from "react";

export function Theme() {
  const [light, set] = useState(() => {
    try {
      return localStorage.getItem("studio-theme") === "light";
    } catch {
      return false;
    }
  });
  useEffect(() => {
    document.documentElement.dataset.theme = light ? "light" : "dark";
    try {
      localStorage.setItem("studio-theme", light ? "light" : "dark");
    } catch {
      /* Keep the theme available for this session. */
    }
  }, [light]);
  const label = light ? "Switch to dark mode" : "Switch to light mode";
  return (
    <button
      className="theme"
      aria-label={label}
      title={label}
      onClick={() => set(!light)}
    >
      {light ? <Moon size={19} /> : <Sun size={19} />}
    </button>
  );
}

export function Background({
  wall,
  color,
  change,
}: {
  wall: React.RefObject<HTMLDivElement | null>;
  color: string;
  change: (value: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(color);
  const [hex, setHex] = useState(color);
  const valid = /^#?[0-9a-f]{6}$/i.test(hex);
  function preview(value: string) {
    setHex(value);
    if (!/^#?[0-9a-f]{6}$/i.test(value)) return;
    const next = "#" + value.replace("#", "").toLowerCase();
    setDraft(next);
    wall.current?.style.setProperty("--draft-color", next);
  }
  function close() {
    wall.current?.style.removeProperty("--draft-color");
    ref.current?.close();
  }
  function apply() {
    if (!valid) return;
    if (draft !== color) change(draft);
    close();
  }
  const rgb = [1, 3, 5].map((i) => parseInt(draft.slice(i, i + 2), 16));
  return (
    <div>
      Background
      <button
        className="swatch"
        title="Choose background color"
        aria-label="Background color"
        onClick={() => {
          preview(color);
          ref.current?.showModal();
        }}
      >
        <i style={{ background: color }} />
        {color.toUpperCase()}
      </button>
      <dialog
        ref={ref}
        onCancel={close}
        onKeyDown={(e) => {
          if (
            e.key === "Enter" &&
            e.target instanceof HTMLInputElement &&
            e.target.type !== "color"
          ) {
            e.preventDefault();
            apply();
          }
        }}
        className="rgb"
        aria-label="Background color"
      >
        <h2>Background color</h2>
        <p>
          Color shows between tiles and around rounded corners. Increase spacing
          to see more of it.
        </p>
        <div className="color-fields">
          <label>
            Pick a color
            <input
              type="color"
              className="sample"
              value={draft}
              onChange={(e) => preview(e.target.value)}
            />
          </label>
          <label>
            Hex
            <input
              type="text"
              aria-invalid={!valid}
              spellCheck={false}
              value={hex}
              onFocus={(e) => e.target.select()}
              onChange={(e) => preview(e.target.value.trim())}
            />
          </label>
        </div>
        {!valid && <p role="alert">Enter six hex digits, like #FAC1D1.</p>}
        {["Red", "Green", "Blue"].map((name, i) => {
          function update(value: number) {
            const channels = [...rgb];
            channels[i] = Math.min(255, Math.max(0, Math.round(value || 0)));
            preview(
              "#" +
                channels.map((n) => n.toString(16).padStart(2, "0")).join(""),
            );
          }
          return (
            <div className="channel" key={name}>
              {name}
              <input
                aria-label={name + " slider"}
                type="range"
                min={0}
                max={255}
                value={rgb[i]}
                onChange={(e) => update(e.target.valueAsNumber)}
              />
              <input
                type="number"
                aria-label={name}
                min={0}
                max={255}
                value={rgb[i]}
                onFocus={(e) => e.target.select()}
                onChange={(e) => update(e.target.valueAsNumber)}
              />
            </div>
          );
        })}
        <div className="actions">
          <button title="Restore previous color" onClick={close}>
            Cancel
          </button>
          <button
            className="export"
            title="Keep background color"
            disabled={!valid}
            onClick={apply}
          >
            Done
          </button>
        </div>
      </dialog>
    </div>
  );
}
