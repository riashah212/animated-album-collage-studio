import type { Album } from "./wall";
import seed from "./seed.json";
export { seed };
type Group = { id: string; title: string; "artist-credit": { name: string }[] };
const storageKey = "after-hours-catalog-v1";
const library = new Map<string, Album>(seed.map((a) => [a.id, a]));
try {
  for (const a of JSON.parse(localStorage.getItem(storageKey) || "[]"))
    if (
      a &&
      typeof a.id === "string" &&
      typeof a.title === "string" &&
      typeof a.artist === "string" &&
      !a.id.startsWith("photo:")
    )
      library.set(a.id, { id: a.id, artist: a.artist, title: a.title });
} catch {}
const normalize = (s: string) =>
  s
    .normalize("NFKD")
    .toLowerCase()
    .replace(/\p{M}|['’]/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
// Reuse normalized search strings between keystrokes without retaining old items.
const index = new WeakMap<
  Album,
  { artist: string; title: string; all: string }
>();
function fields(a: Album) {
  let entry = index.get(a);
  if (!entry) {
    const artist = normalize(a.artist),
      title = normalize(a.title);
    entry = { artist, title, all: artist + " " + title };
    index.set(a, entry);
  }
  return entry;
}
export function matches(q: string, artists: string[], albums: Album[]) {
  if (!q) {
    const wanted = new Set(artists.map(normalize));
    return [...library.values()].filter((a) => wanted.has(fields(a).artist));
  }
  const key = normalize(q);
  const words = key.split(" ");
  const rank = (a: Album) =>
    fields(a).artist === key ? 0 : fields(a).title === key ? 1 : 2;
  return [...albums, ...library.values()]
    .filter((a) => words.every((w) => fields(a).all.includes(w)))
    .sort((a, b) => rank(a) - rank(b));
}
