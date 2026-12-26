import { spotifyAlbumId, type Album } from "./wall";

const pending = new Map<string, Promise<string | undefined>>();
export function cachedAlbumId(album: Album) {
  const known = spotifyAlbumId(album);
  if (known || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(album.id))
    return known;
  const key = "spotify-release:" + album.id;
  try {
    const cached = localStorage.getItem(key);
    if (cached && /^[a-zA-Z0-9]{22}$/.test(cached)) return cached;
  } catch {
    /* Storage is optional. */
  }
}
export function resolveAlbum(album: Album): Promise<string | undefined> {
  const known = cachedAlbumId(album);
  if (known || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(album.id))
    return Promise.resolve(known);
  const key = "spotify-release:" + album.id;
  const existing = pending.get(key);
  if (existing) return existing;
  const request = lookup(album.id)
    .then((id) => {
      if (id)
        try {
          localStorage.setItem(key, id);
        } catch {
          /* Private browsing. */
        }
      return id;
    })
    .catch(() => undefined)
    .finally(() => pending.delete(key));
  pending.set(key, request);
  return request;
}

async function lookup(group: string) {
  const signal = AbortSignal.timeout(10000);
  for (let attempt = 0; attempt < 4; attempt++) {
    const response = await fetch("/catalog?group=" + group, { signal });
    if (response.status === 429 || response.status === 503) {
      const wait = Number(response.headers.get("retry-after") || "2");
      if (!Number.isFinite(wait) || wait > 3 || attempt === 3) return;
      await new Promise((resolve) =>
        setTimeout(resolve, Math.max(1250, wait * 1000)),
      );
      continue;
    }
    if (!response.ok) return;
    const { spotifyId } = await response.json();
    if (typeof spotifyId === "string" && /^[A-Za-z0-9]{22}$/.test(spotifyId))
      return spotifyId;
    return;
  }
}

export async function desktopInstalled(): Promise<boolean | null> {
  if (!["localhost", "127.0.0.1"].includes(location.hostname)) return null;
  try {
    const value = await (
      await fetch("/spotify-installed", { signal: AbortSignal.timeout(2000) })
    ).json();
    return typeof value === "boolean" ? value : null;
  } catch {
    return null;
  }
}
