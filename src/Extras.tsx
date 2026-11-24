import type { Settings, Album } from "./wall";
export function Layout({
  s,
  set,
}: {
  s: Settings;
  set: (s: Settings) => void;
}) {
  return (
    <div className="layout-field">
      <label>
        <strong>Layout</strong>
        <select
          aria-label="Layout"
          value={s.smart ? "smart" : "grid"}
          onChange={(e) => set({ ...s, smart: e.target.value === "smart" })}
        >
          <option value="grid">Regular grid</option>
          <option value="smart">Smart · expand to fill</option>
        </select>
      </label>
      <p>
        {s.smart
          ? "Larger tiles fill gaps without repeats."
          : "Equal tiles in rows and columns."}
      </p>
    </div>
  );
}
export function Direction({
  s,
  set,
}: {
  s: Settings;
  set: (s: Settings) => void;
}) {
  return (
    <div>
      <label>
        <strong>Direction</strong>
        <select
          aria-label="Animation direction"
          value={s.direction ?? "Alternating"}
          onChange={(e) =>
            set({ ...s, direction: e.target.value as Settings["direction"] })
          }
        >
          {["Alternating", "Left", "Right", "Up", "Down"].map((d) => (
            <option key={d}>{d}</option>
          ))}
        </select>
      </label>
    </div>
  );
}
export function Transform({
  apply,
}: {
  apply: (fn: (a: Album) => Album) => void;
}) {
  return (
    <>
      <button
        title="Rotate clockwise by 90 degrees"
        onClick={() =>
          apply((a) => ({ ...a, rotation: ((a.rotation ?? 0) + 90) % 360 }))
        }
      >
        Rotate ↻
      </button>
      <button
        title="Flip horizontally"
        onClick={() => apply((a) => ({ ...a, mirror: !a.mirror }))}
      >
        Mirror
      </button>
    </>
  );
}
