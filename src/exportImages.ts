// Keep recently exported covers reusable across formats without retaining
// an unbounded collection of decoded bitmaps or duplicating private photos.
const covers = new Map<string, Blob>();
const limit = 32 * 1024 * 1024;
let bytes = 0;
export async function fetchArtwork(src: string, signal?: AbortSignal) {
  const cached = covers.get(src);
  if (cached) {
    covers.delete(src);
    covers.set(src, cached);
    return cached;
  }
  const timeout = AbortSignal.timeout(8000);
  const response = await fetch(src, {
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    cache: "force-cache",
  });
  if (!response.ok) throw Error("Artwork unavailable");
  const blob = await response.blob();
  if (!/^image\/(jpeg|png|webp|gif)$/.test(blob.type))
    throw Error("Unsupported image");
  if (
    src.startsWith("https://coverartarchive.org/") &&
    blob.size <= limit &&
    !covers.has(src)
  ) {
    while (bytes + blob.size > limit) {
      const oldest = covers.keys().next().value!;
      bytes -= covers.get(oldest)!.size;
      covers.delete(oldest);
    }
    covers.set(src, blob);
    bytes += blob.size;
  }
  return blob;
}
