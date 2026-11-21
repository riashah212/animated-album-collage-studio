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

function Studio() {
  const [albums, change] = useState<Album[]>(seed.slice(0, 15));
  const [q, query] = useState("");
  const [remote, setRemote] = useState<Album[]>([]);
  const [error, report] = useState("");
  useEffect(() => {
    setRemote([]);
    report("");
    if (!q.trim()) return;
    const c = new AbortController();
    const timer = setTimeout(
      () =>
        search(q, false, c.signal)
          .then((rows) => {
            if (!c.signal.aborted) setRemote(rows);
          })
          .catch(() => {
            if (!c.signal.aborted) report("Showing local results only");
          }),
      300,
    );
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [q]);
  const results = q
    ? [
        ...new Map(
          [...matches(q, [], []), ...remote].map((a) => [a.id, a]),
        ).values(),
      ]
    : albums;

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
        <div className="grid grid-cols-5">
          {albums.map((a) => (
            <img
              key={a.id}
              className="w-full aspect-square object-cover"
              src={art(a)}
              alt={a.title}
            />
          ))}
        </div>
        <Generate albums={albums} cells={15} applyMix={change} />
        <p role="status">{error}</p>
        <input
          placeholder="Search artists or albums"
          value={q}
          onChange={(e) => query(e.target.value)}
        />
        {results.map((a) => {
          const added = albums.some((b) => a.id === b.id);
          return (
            <button
              key={a.id}
              aria-label={(added ? "Remove " : "Add ") + a.title}
              onClick={() =>
                change(
                  added ? albums.filter((b) => b.id !== a.id) : [...albums, a],
                )
              }
            >
              {a.title} — {a.artist}
            </button>
          );
        })}
      </div>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<Studio />);
