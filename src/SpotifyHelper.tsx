import { useEffect, useState } from "react";

type State = { supported: boolean; running: boolean; login: boolean };
type Action = "status" | "start" | "stop" | "enable" | "disable";
export function SpotifyHelper({ installed }: { installed: boolean | null }) {
  const [state, setState] = useState<State>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function update(action: Action) {
    if (state && (action === "enable" || action === "disable"))
      setState({ ...state, login: action === "enable" });
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/spotify-helper", {
        method: "POST",
        headers: { "X-Collage-Action": action },
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw Error();
      setState(await response.json());
    } catch {
      setState(state);
      setError(
        "Couldn’t reach the helper. Check that the local editor is running and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  const local =
    ["localhost", "127.0.0.1"].includes(location.hostname) &&
    ["5173", "4173"].includes(location.port);
  useEffect(() => {
    if (local) void update("status");
  }, [local]);
  if (!local || state?.supported === false)
    return <p>Album links open in the Spotify web player.</p>;
  return (
    <div className="helper-panel" aria-busy={busy}>
      <p role="status">
        {busy && <span className="spinner" aria-hidden="true" />}
        {state
          ? `Desktop helper: ${state.running ? "running" : "stopped"}`
          : error
            ? "Desktop helper unavailable"
            : "Checking desktop helper…"}
        {installed === false
          ? " · Spotify not found"
          : installed
            ? " · Spotify installed"
            : ""}
      </p>
      {state && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={busy}
              title={
                state.running
                  ? "Use the web player instead"
                  : "Run in the background without a Terminal window"
              }
              onClick={() => update(state.running ? "stop" : "start")}
            >
              {state.running ? "Stop helper" : "Start helper"}
            </button>
            <label
              className="flex items-center gap-2"
              title="Start the helper automatically when you sign in to this computer"
            >
              <input
                type="checkbox"
                checked={state.login}
                disabled={busy}
                onChange={(e) =>
                  update(e.target.checked ? "enable" : "disable")
                }
              />
              Start at login
            </label>
          </div>
          <p>
            {installed === false
              ? "New exports open in the web player. Install Spotify and reload the editor to use the desktop app."
              : state.running
                ? installed
                  ? "New exports open in the desktop app. Leave the helper running. You can close the editor."
                  : "Spotify installation unconfirmed. New exports will try the desktop app first."
                : "New exports open in the web player. For the desktop app, start the helper before exporting."}{" "}
            {state.login &&
              !state.running &&
              "The helper will start at your next login."}
          </p>
        </>
      )}
      {error && (
        <p role="alert">
          {error}{" "}
          <button disabled={busy} onClick={() => update("status")}>
            Retry
          </button>
        </p>
      )}
    </div>
  );
}
