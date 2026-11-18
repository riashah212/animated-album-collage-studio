import { createRoot } from "react-dom/client";
import "@fontsource-variable/dm-sans";
import "@fontsource/dm-serif-display";
import "./style.css";
import { useState, useEffect, useRef } from "react";
import seed from "./seed.json";
import { art, type Album } from "./wall";
import "./wall.css";
import { matches } from "./music";

function Studio() {
  const [albums, change] = useState<Album[]>(seed.slice(0, 15));
  const [q, query] = useState("");
  const results = q ? matches(q, [], []) : albums;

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
