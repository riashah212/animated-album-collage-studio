import { createRoot } from "react-dom/client";
import "@fontsource-variable/dm-sans";
import "@fontsource/dm-serif-display";
import "./style.css";

function Studio() {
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
        <p>Create a wallpaper from your favorite albums.</p>
      </div>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<Studio />);
