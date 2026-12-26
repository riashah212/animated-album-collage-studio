import { cachedAlbumId, desktopInstalled, resolveAlbum } from "./albumLinks";
import { fetchArtwork } from "./exportImages";
import { suggestGrid, fitMix } from "./display";
import { mount, prepare, type Album, type Settings } from "./wall";
import css from "./wall.css?inline";

async function image(src: string, signal?: AbortSignal): Promise<string> {
  const blob = await fetchArtwork(src, signal);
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
  reportMissing: (items: Album[]) => void,
) {
  const items = albums.map((a) => {
    const spotifyId =
      s.spotify && !a.id.startsWith("photo:") && cachedAlbumId(a);
    return prepare(spotifyId ? { ...a, spotifyId } : a);
  });
  if (items.some((a) => a.id.startsWith("photo:") && !a.src))
    throw Error("Photo unavailable");
  const detect =
    s.spotify && items.some((a) => !a.id.startsWith("photo:"))
      ? desktopInstalled()
      : Promise.resolve(null);
  progress("Preparing wallpaper…");
  const unresolved = albums.flatMap((a, i) =>
    s.spotify && !a.id.startsWith("photo:") && !items[i].uri ? [i] : [],
  );
  // Look up links alongside artwork, not one timeout per album. Keep the
  // results separate so a late response cannot overwrite embedded artwork.
  const deadline = AbortSignal.timeout(6000);
  const lookups = (async () => {
    for (const i of unresolved) {
      if (deadline.aborted) break;
      const spotifyId = await resolveAlbum(albums[i]);
      if (deadline.aborted) break;
      if (spotifyId) {
        items[i].uri = "spotify:album:" + spotifyId;
        items[i].web = "https://open.spotify.com/album/" + spotifyId;
      }
    }
  })();
  const artwork = new Map<string, Promise<string>>();
  const artDeadline = AbortSignal.timeout(10000);
  function cover(src: string) {
    const base = src.replace(/front-(250|500)$/, "front-");
    let job = artwork.get(base);
    if (!job) {
      job = image(base + "500", artDeadline).catch(() =>
        image(base + "250", artDeadline),
      );
      artwork.set(base, job);
    }
    return job;
  }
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
          if (!a.id.startsWith("photo:")) {
            if (artDeadline.aborted) throw Error("Artwork timeout");
            a.src = await cover(a.src);
          } else a.src = await image(a.src);
        } catch {
          if (a.id.startsWith("photo:")) {
            failed = true;
            throw Error("Photo unavailable");
          }
          linked++;
        }
        if (!failed) progress("Saving " + ++done + " / " + items.length);
      }
    }),
  );
  if (unresolved.length && !deadline.aborted) {
    progress("Checking Spotify links…");
    await Promise.race([
      lookups,
      new Promise<void>((resolve) =>
        deadline.addEventListener("abort", () => resolve(), { once: true }),
      ),
    ]);
  }
  const missing = unresolved.filter((i) => !items[i].uri).map((i) => albums[i]);
  reportMissing(missing);
  progress("Finishing HTML…");
  const desktop = await detect;
  const music = items.filter((a) => a.uri && s.spotify);
  const signatures = desktop === false ? [] : await sign(items, music);
  const data = JSON.stringify([
    items,
    { ...s, movie: undefined },
    false,
    signatures,
    null,
    desktop,
  ]).replaceAll("<", "\\u003c");
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Animated Album Collage Studio</title><style>${css}body{margin:0;background:#171011;display:grid;place-items:center;height:100vh}.wall{width:100vw;height:100vh}</style><body><div class="wall"></div><script>const args=${data};if(args[1].displayMode==='auto'&&screen.width&&screen.height)Object.assign(args[1],(${suggestGrid.toString()})(screen.width,screen.height));if(args[1].uniqueMix&&!args[1].smart&&args[1].displayMode==="auto")Object.assign(args[1],(${fitMix.toString()})(args[1],args[0].length));(${mount.toString()})(document.querySelector('.wall'),...args)</script></body></html>`;
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([html], { type: "text/html" }));
  link.download = "index.html";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  return (
    (linked ? linked + " covers still need internet." : "Artwork embedded.") +
    (missing.length
      ? " " + missing.length + " missing Spotify links. See Spotify settings."
      : "") +
    (!music.length
      ? ""
      : desktop === false
        ? " Spotify web player enabled."
        : signatures.length
          ? " Native Spotify enabled."
          : " Web player enabled. For desktop, start the Spotify helper and export again.")
  );
}
