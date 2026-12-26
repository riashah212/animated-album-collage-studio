import { useLayoutEffect, useRef, useState, useEffect } from "react";
import { get, set as store, del, keys, createStore } from "idb-keyval";
import { restorePhotos } from "./photos";
import { type Album, type Settings } from "./wall";
import { Undo2, Redo2, FolderOpen, Save, Trash2 } from "lucide-react";
export type Design = { albums: Album[]; settings: Settings };
// Never trust transient blob URLs or malformed framing from a saved design.
export function restoreLibrary(rows: Album[]) {
  if (!Array.isArray(rows)) throw Error("Missing library");
  const items = new Map<string, Album>();
  for (const row of rows) {
    if (
      !row ||
      typeof row.id !== "string" ||
      !row.id ||
      typeof row.title !== "string" ||
      typeof row.artist !== "string"
    )
      continue;
    const { photo, ...a } = row;
    if (
      !Array.isArray(a.position) ||
      a.position.length !== 2 ||
      !a.position.every((n) => Number.isFinite(n) && n >= 0 && n <= 100)
    )
      delete a.position;
    if (typeof a.zoom !== "number" || !(a.zoom >= 1 && a.zoom <= 3))
      delete a.zoom;
    if (![0, 90, 180, 270].includes(a.rotation ?? 0)) delete a.rotation;
    if (
      typeof a.focus !== "string" ||
      !["left", "right", "top", "bottom", "center"].includes(a.focus)
    )
      delete a.focus;
    if (typeof a.link !== "string" || !/^https?:\/\//i.test(a.link))
      delete a.link;
    items.set(a.id, a);
  }
  if (rows.length && !items.size) throw Error("Unreadable library");
  return [...items.values()];
}
const projects = createStore("after-hours-projects", "designs");

// A React commit groups a library change and its layout adjustment into one edit.
export function useHistory(doc: Design, apply: (d: Design) => void) {
  const last = useRef(doc),
    past = useRef<Design[]>([]),
    future = useRef<Design[]>([]);
  const [, refresh] = useState(0);
  const time = useRef(0),
    lastInput = useRef<Element | null>(null);
  useLayoutEffect(() => {
    const previous = last.current;
    if (previous.albums === doc.albums && previous.settings === doc.settings)
      return;
    const now = performance.now();
    const continuous = document.activeElement?.matches(
      "input[type=range],input[type=color],input[type=text],textarea",
    );
    if (
      !continuous ||
      lastInput.current !== document.activeElement ||
      !time.current ||
      now - time.current > 500
    )
      past.current.push(previous);
    lastInput.current = document.activeElement;
    time.current = continuous ? now : 0;
    if (past.current.length > 80) past.current.shift();
    future.current = [];
    last.current = doc;
    refresh((n) => n + 1);
  }, [doc.albums, doc.settings]);
  function travel(from: Design[], to: Design[]) {
    const item = from.pop();
    if (!item) return;
    to.push(last.current);
    last.current = item;
    time.current = 0;
    apply(item);
  }
  return {
    undo: () => travel(past.current, future.current),
    redo: () => travel(future.current, past.current),
    canUndo: !!past.current.length,
    canRedo: !!future.current.length,
  };
}
export function Studio({
  doc,
  load,
  clear,
  history,
}: {
  doc: Design;
  load: (d: Design) => void;
  clear: () => void;
  history: ReturnType<typeof useHistory>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [mode, open] = useState(""),
    [names, list] = useState<string[]>([]),
    [name, rename] = useState(""),
    [error, report] = useState("");
  const [operation, setOperation] = useState("");
  const [checking, checkNames] = useState(false);
  const request = useRef(0);
  const current = (id: number) =>
    request.current === id && dialog.current?.open;
  async function show(next: string) {
    const id = ++request.current;
    setOperation("");
    open(next);
    report("");
    dialog.current?.showModal();
    if (next === "Projects" || next === "Save project") {
      list([]);
      checkNames(true);
      try {
        const names = (await keys<string>(projects))
          .filter((k) => typeof k === "string")
          .sort();
        if (current(id)) list(names);
      } catch {
        if (current(id)) report("Browser storage unavailable.");
      } finally {
        if (current(id)) checkNames(false);
      }
    }
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (!(e.metaKey || e.ctrlKey) || document.querySelector("dialog[open]"))
        return;
      const k = e.key.toLowerCase();
      if (k === "s") {
        e.preventDefault();
        void show("Save project");
        return;
      }
      if (
        (e.target as HTMLElement).matches(
          "input,textarea,select,[contenteditable]",
        )
      )
        return;
      if (k === "z" || k === "y") {
        e.preventDefault();
        if (e.shiftKey || k === "y") history.redo();
        else history.undo();
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const close = () => dialog.current?.close();
  return (
    <div
      className="studio-tools project-tools"
      role="group"
      aria-label="Project tools"
    >
      <button
        title="Undo last edit (⌘/Ctrl Z)"
        aria-label="Undo"
        disabled={!history.canUndo}
        onClick={history.undo}
      >
        <Undo2 />
      </button>
      <button
        title="Redo edit (⌘/Ctrl Shift Z)"
        aria-label="Redo"
        disabled={!history.canRedo}
        onClick={history.redo}
      >
        <Redo2 />
      </button>
      <button
        title="Save a named copy on this device (⌘/Ctrl S)"
        onClick={() => show("Save project")}
      >
        <Save />
        Save
      </button>
      <button
        title="Load or delete a saved design"
        onClick={() => show("Projects")}
      >
        <FolderOpen />
        Projects
      </button>
      <button
        title="Start fresh without deleting saved projects"
        onClick={() => show("Clear all?")}
      >
        <Trash2 />
        Clear all
      </button>
      <dialog
        ref={dialog}
        onClose={(e) => {
          if (!e.currentTarget.open) open("");
        }}
      >
        <h2>{mode}</h2>
        {operation && (
          <p role="status">
            <span className="spinner" aria-hidden="true" />
            {operation}
          </p>
        )}
        {checking && mode !== "Clear all?" && (
          <p role="status">
            <span className="spinner" aria-hidden="true" />
            Checking saved projects…
          </p>
        )}
        {mode === "Clear all?" && (
          <>
            <p>
              Reset the layout and remove everything from this wallpaper. Saved
              projects won’t change.
            </p>
            <button
              title="Clear this design"
              onClick={() => {
                rename("");
                clear();
                close();
              }}
            >
              Start fresh
            </button>
          </>
        )}
        {mode === "Save project" && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const key = name.trim();
              if (!key || checking) return;
              const id = ++request.current;
              setOperation("Saving project…");
              try {
                await store(
                  key,
                  { ...doc, albums: doc.albums.map(({ photo, ...a }) => a) },
                  projects,
                );
                if (!current(id)) return;
                rename(key);
                close();
              } catch {
                if (current(id))
                  report("Could not save. Check available storage.");
              } finally {
                if (current(id)) setOperation("");
              }
            }}
          >
            <p>
              Saved in this browser. To update your wallpaper, export it again.
            </p>
            <input
              type="text"
              className="replace-search"
              aria-label="Project name"
              placeholder="Project name"
              value={name}
              onChange={(e) => rename(e.target.value)}
            />
            <button
              title="Save this design locally"
              disabled={checking || !name.trim()}
            >
              {names.includes(name.trim())
                ? "Overwrite saved project"
                : "Save project"}
            </button>
          </form>
        )}
        {mode === "Projects" && (
          <>
            {!checking && !error && !names.length && (
              <p>No saved projects yet. Choose Save to create one.</p>
            )}
            {names.map((key) => (
              <div className="project-line" key={key}>
                <button
                  title={"Load " + key}
                  onClick={async () => {
                    const id = ++request.current;
                    setOperation("Loading project…");
                    try {
                      const d = await get<Design>(key, projects);
                      if (!current(id)) return;
                      if (!d) throw Error();
                      const albums = await restorePhotos(
                        restoreLibrary(d.albums),
                      );
                      if (!current(id)) {
                        for (const a of albums)
                          if (a.photo) URL.revokeObjectURL(a.photo);
                        return;
                      }
                      load({ ...d, albums });
                      rename(key);
                      close();
                    } catch {
                      if (current(id)) report("Could not load this project.");
                    } finally {
                      if (current(id)) setOperation("");
                    }
                  }}
                >
                  {key}
                </button>
                <button
                  title={"Delete saved project " + key}
                  onClick={async () => {
                    if (confirm("Delete saved project “" + key + "”?")) {
                      const id = ++request.current;
                      setOperation("Deleting project…");
                      try {
                        await del(key, projects);
                      } catch {
                        if (current(id))
                          report("Could not delete this project.");
                        return;
                      } finally {
                        if (current(id)) setOperation("");
                      }
                      if (!dialog.current?.open) return;
                      if (name === key) rename("");
                      list((rows) => rows.filter((n) => n !== key));
                    }
                  }}
                >
                  <Trash2 />
                </button>
              </div>
            ))}
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <button className="mt-4" title="Close dialog" onClick={close}>
          Close
        </button>
      </dialog>
    </div>
  );
}
