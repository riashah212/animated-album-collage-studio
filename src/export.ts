import { fetchArtwork } from "./exportImages";
import { suggestGrid, fitMix } from "./display";
import { mount, prepare, type Album, type Settings } from "./wall";
import css from "./wall.css?inline";

async function image(src: string): Promise<string> {
  const blob = await fetchArtwork(src);
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}
async function sign(
  items: ReturnType<typeof prepare>[],
  music: ReturnType<typeof prepare>[],
) {
  let signatures: string[] = [];

  if (music.length && ["localhost", "127.0.0.1"].includes(location.hostname)) {
    try {
      const response = await fetch("http://127.0.0.1:49372/sign", {
        method: "POST",
        body: JSON.stringify(music.map((a) => a.uri)),
        signal: AbortSignal.timeout(1500),
      });
      if (response.ok) {
        const signed: string[] = await response.json();
        let i = 0;
        signatures = items.map((a) => (a.uri ? signed[i++] : ""));
      }
    } catch {
      /* The optional macOS companion is not running. */
    }
  }
  return signatures;
}
export async function download(
  albums: Album[],
  s: Settings,
  progress: (text: string) => void,
) {
  const items = albums.map(prepare);
  if (items.some((a) => !a.uri && !a.src)) throw Error("Photo unavailable");
  const music = items.filter((a) => a.uri && s.spotify);
  const signing = sign(items, music);
  let next = 0,
    done = 0,
    linked = 0;
  progress("Preparing artwork…");
  // Don't leave workers writing stale progress after a failed export.
  let failed = false;
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      while (!failed && next < items.length) {
        const a = items[next++];
        try {
          if (a.uri) {
            const base = a.src.replace(/front-(250|500)$/, "front-");
            a.src = await image(base + "500").catch(() => image(base + "250"));
          } else a.src = await image(a.src);
        } catch {
          if (!a.uri) {
            failed = true;
            throw Error("Photo unavailable");
          }
          linked++;
        }
        if (!failed) progress("Saving " + ++done + " / " + items.length);
      }
    }),
  );
  const signatures = await signing;
  const data = JSON.stringify([
    items,
    { ...s, movie: undefined },
    false,
    signatures,
  ]).replaceAll("<", "\\u003c");
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Animated Album Collage Studio</title><style>${css}body{margin:0;background:#171011;display:grid;place-items:center;height:100vh}.wall{width:100vw;height:100vh}</style><body><div class="wall"></div><script>const args=${data};if(args[1].displayMode==='auto'&&screen.width&&screen.height)Object.assign(args[1],(${suggestGrid.toString()})(screen.width,screen.height));if(args[1].uniqueMix&&!args[1].smart&&args[1].displayMode==="auto")Object.assign(args[1],(${fitMix.toString()})(args[1],args[0].length));(${mount.toString()})(document.querySelector('.wall'),...args)</script></body></html>`;
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([html], { type: "text/html" }));
  link.download = "index.html";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  return (
    (linked ? linked + " covers still need internet." : "Artwork embedded.") +
    (!music.length
      ? ""
      : signatures.length
        ? " Native Spotify enabled."
        : " Using Spotify web links.")
  );
}
