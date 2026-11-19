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
let available = 0;
const cache = new Map<string, Album[]>();
export function searchArtists(artists: string[], signal: AbortSignal) {
  const clauses = artists.map(
    (name) => 'artist:"' + name.replace(/["\\]/g, " ").slice(0, 60) + '"',
  );
  return lookup(
    "(" +
      clauses.join(" OR ") +
      ") AND primarytype:Album AND status:official NOT secondarytype:*",
    "",
    signal,
    100,
  );
}
export async function search(
  term: string,
  artistOnly: boolean,
  signal: AbortSignal,
) {
  // Keep exact matches even when the expanded token query exceeds the
  // catalog proxy's 512-character limit. Drop whole clauses, not syntax.
  const phrase = '"' + term.replace(/["\\]/g, " ").slice(0, 100) + '"';
  const filter =
    " AND primarytype:Album AND status:official NOT secondarytype:*";
  const exact = "artist:" + phrase + "^4 OR releasegroup:" + phrase + "^4";
  const clauses = normalize(term)
    .split(" ")
    .filter(Boolean)
    .slice(0, 8)
    .map((w) => "(artist:" + w + "* OR releasegroup:" + w + "*)");
  function build() {
    if (artistOnly) return "artist:" + phrase + filter;
    return (
      "(" +
      exact +
      (clauses.length ? " OR (" + clauses.join(" AND ") + ")" : "") +
      ")" +
      filter
    );
  }
  let query = build();
  while (query.length > 512 && clauses.length) {
    clauses.pop();
    query = build();
  }
  return lookup(query, term, signal, 24);
}
async function lookup(
  query: string,
  term: string,
  signal: AbortSignal,
  limit: number,
) {
  const cached = cache.get(query);
  if (cached) return cached;
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(10000)]);
  const busy = () => Error("MusicBrainz is busy. Try again shortly.");
  for (let attempt = 0; attempt < 3; attempt++) {
    while (Date.now() < available) {
      deadline.throwIfAborted();
      const delay = available - Date.now();
      if (delay > 3000) throw busy();
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          deadline.removeEventListener("abort", cancel);
          resolve();
        }, delay);
        function cancel() {
          clearTimeout(timer);
          reject(deadline.reason);
        }
        deadline.addEventListener("abort", cancel, { once: true });
      });
    }
    deadline.throwIfAborted();
    available = Date.now() + 1200;
    const response = await fetch(
      "/catalog?fmt=json&limit=" +
        limit +
        "&query=" +
        encodeURIComponent(query.replace(/[\uD800-\uDFFF]/gu, "\uFFFD")),
      { signal: deadline },
    );
    if ([429, 503].includes(response.status)) {
      const value = response.headers.get("retry-after") ?? "";
      const retry = /^\d+$/.test(value)
        ? Number(value) * 1000
        : Date.parse(value) - Date.now();
      available = Math.max(
        available,
        Date.now() +
          Math.max(
            1250 + Math.random() * 250,
            Number.isFinite(retry) ? retry : 0,
          ),
      );
      continue;
    }
    if (!response.ok) break;
    const rows: Group[] = (await response.json())["release-groups"];
    if (!Array.isArray(rows)) throw busy();
    const result = rows
      .filter(
        (g) =>
          g &&
          typeof g.id === "string" &&
          g.id &&
          !g.id.startsWith("photo:") &&
          typeof g.title === "string" &&
          Array.isArray(g["artist-credit"]) &&
          g["artist-credit"].length &&
          g["artist-credit"].every((c) => typeof c?.name === "string"),
      )
      .map((g) => ({
        id: g.id,
        title: g.title,
        artist: g["artist-credit"].map((c) => c.name).join(", "),
      }));
    if (rows.length && !result.length) throw busy();
    // Prefer exact artist matches over tribute records that mention the artist.
    const key = term.toLowerCase();
    const rank = (a: Album) =>
      a.artist.toLowerCase() === key
        ? 0
        : a.title.toLowerCase() === key
          ? 1
          : 2;
    result.sort((a, b) => rank(a) - rank(b));
    for (const album of result) library.set(album.id, album);
    while (library.size > 624) library.delete([...library.keys()][seed.length]);
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify([...library.values()].slice(-600)),
      );
    } catch {}
    if (cache.size >= 100) cache.clear();
    cache.set(query, result);
    return result;
  }
  throw busy();
}
