import { createRoot } from "react-dom/client";
import "@fontsource-variable/dm-sans";
import "@fontsource/dm-serif-display";
import "./style.css";
import { useState, useEffect, useRef } from "react";
import seed from "./seed.json";
import { art, type Album } from "./wall";
import "./wall.css";

function Studio() {
  const [albums, change] = useState<Album[]>(seed.slice(0, 15));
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
      </div>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<Studio />);
