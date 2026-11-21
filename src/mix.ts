import { matches, searchArtists, seed } from "./music";
import { isPhoto } from "./photos";
import { art, type Album } from "./wall";

function shuffle<T>(source: T[]) {
  const items = [...source];
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

// Rotate through artists before taking another release by the same artist.
function diverse(items: Album[]) {
  const groups = new Map<string, Album[]>();
  for (const a of shuffle(items)) {
    if (!groups.has(a.artist)) groups.set(a.artist, []);
    groups.get(a.artist)!.push(a);
  }
  const result: Album[] = [];
  while (groups.size) {
    for (const [artist, group] of groups) {
      result.push(group.pop()!);
      if (!group.length) groups.delete(artist);
    }
  }
  return result;
}

function identity(a: Album) {
  if (isPhoto(a)) return a.id;
  return [a.artist, a.title]
    .map((value) =>
      value
        .normalize("NFKD")
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]/gu, ""),
    )
    .join(":");
}
export async function makeMix(
  original: Album[],
  cells: number,
  signal: AbortSignal,
  previous: Album[] = [],
  progress: (message: string) => void = () => {},
) {
  const selected = new Set(original.map(identity));
  function distinct(items: Album[]) {
    const seen = new Set(selected);
    return items.filter((a) => {
      const key = identity(a);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  const artists = [
    ...new Set(original.filter((a) => !isPhoto(a)).map((a) => a.artist)),
  ];
  const desired = Math.max(cells - original.length, Math.ceil(cells / 3));
  const used = new Set(previous.map((a) => a.id));
  const picks: Album[] = [];
  const tried = new Set<string>();
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(18000)]);
  let personalized = false;
  async function add(pool: Album[], related: boolean) {
    const candidates = diverse(distinct(pool))
      .filter((a) => !tried.has(a.id))
      .sort((a, b) => Number(used.has(a.id)) - Number(used.has(b.id)));
    let cursor = 0;
    // Keep image requests bounded; failed covers don't consume a square.
    await Promise.all(
      Array.from({ length: 6 }, async () => {
        while (
          cursor < candidates.length &&
          picks.length < desired &&
          !deadline.aborted
        ) {
          const a = candidates[cursor++];
          tried.add(a.id);
          const size = await checkCover(a, deadline);
          if (!size || picks.length >= desired || deadline.aborted) continue;
          selected.add(identity(a));
          picks.push({ ...a, coverSize: size });
          personalized ||= related;
          progress("Found " + picks.length + " of " + desired + " covers…");
        }
      }),
    );
  }
  const favorites = shuffle(artists);
  const others = shuffle(
    [...new Set(seed.map((a) => a.artist))].filter((a) => !artists.includes(a)),
  );
  await add(matches("", artists, original), true);
  let catalogAvailable = true;
  for (const names of [favorites, others]) {
    if (names === others)
      await add([...seed, ...matches("", others, original)], false);
    if (!catalogAvailable) break;
    for (
      let i = 0;
      i < names.length && picks.length < desired && !deadline.aborted;
      i += 5
    ) {
      const group = names.slice(i, i + 5);
      try {
        const rows = await searchArtists(
          group,
          AbortSignal.any([deadline, AbortSignal.timeout(5000)]),
        );
        await add(
          rows.filter((a) =>
            group.some((name) => name.toLowerCase() === a.artist.toLowerCase()),
          ),
          names === favorites,
        );
      } catch {
        signal.throwIfAborted();
        catalogAvailable = false;
        break;
      }
    }
  }
  signal.throwIfAborted();
  const retained = shuffle(original);
  const visible = shuffle([
    ...picks,
    ...retained.splice(0, Math.max(0, cells - picks.length)),
  ]);
  return {
    items: [...visible, ...retained],
    count: picks.length,
    personalized,
  };
}

function checkCover(a: Album, signal: AbortSignal) {
  return new Promise<250 | 500 | undefined>((resolve) => {
    const img = new Image();
    const timeout = AbortSignal.any([signal, AbortSignal.timeout(10000)]);
    let size: 250 | 500 = 250;
    function finish(result?: 250 | 500) {
      timeout.removeEventListener("abort", abort);
      img.onload = img.onerror = null;
      if (!result) img.removeAttribute("src");
      resolve(result);
    }
    function abort() {
      finish();
    }
    timeout.addEventListener("abort", abort);
    img.onload = () => finish(size);
    img.onerror = () => {
      if (size === 500) return finish();
      size = 500;
      img.src = art(a, size);
    };
    img.src = art(a, size);
  });
}
