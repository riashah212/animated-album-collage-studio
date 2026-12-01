import { getMany, setMany, delMany } from "idb-keyval";
import type { Album } from "./wall";

export const isPhoto = (a: Album) => a.id.startsWith("photo:");
export async function restorePhotos(items: Album[]) {
  const photos = items.filter(isPhoto);
  if (!photos.length) return items;
  const blobs = await getMany<Blob>(photos.map((a) => a.id));
  const sources = new Map(
    photos.map((a, i) => [
      a.id,
      blobs[i] instanceof Blob && blobs[i].type.startsWith("image/")
        ? URL.createObjectURL(blobs[i])
        : undefined,
    ]),
  );
  return items.map((a) =>
    isPhoto(a) ? { ...a, photo: sources.get(a.id) } : a,
  );
}
export function discardPhotos(items: Album[]) {
  const photos = items.filter(isPhoto);
  if (!photos.length) return;
  for (const a of photos) if (a.photo) URL.revokeObjectURL(a.photo);
  void delMany(photos.map((a) => a.id)).catch(() => {});
}
// Bound decoded dimensions and remove camera metadata before saving locally.
async function resize(file: File) {
  const bitmap = await createImageBitmap(file);
  try {
    // Canvas encoding flattens animations. Keep validated GIF bytes intact.
    const header = await file.slice(0, 6).text();
    if (header === "GIF87a" || header === "GIF89a")
      return file.slice(0, file.size, "image/gif");
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas
      .getContext("2d")!
      .drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(Error("Invalid image"))),
        "image/webp",
        0.9,
      ),
    );
  } finally {
    bitmap.close();
  }
}
export async function importPhotos(files: File[]) {
  const entries: { id: string; title: string; blob: Blob }[] = [];
  for (const file of files) {
    try {
      entries.push({
        id: "photo:" + crypto.randomUUID(),
        title: file.name.replace(/\.[^.]+$/, ""),
        blob: await resize(file),
      });
    } catch {
      /* A bad file should not block the rest of the batch. */
    }
  }
  if (!entries.length)
    throw Error("Choose a supported photo, such as a JPEG or PNG.");
  await setMany(entries.map((a) => [a.id, a.blob]));
  return entries.map(({ id, title, blob }) => ({
    id,
    title,
    artist: "Photo",
    photo: URL.createObjectURL(blob),
  }));
}
