export type Album = {
  id: string;
  title: string;
  artist: string;
  fit?: "fill" | "fit";
  focus?: string;
  position?: [number, number];
  zoom?: number;
  rotation?: number;
  mirror?: boolean;
  coverSize?: 250 | 500;
  photo?: string;
  link?: string;
};
export const art = (a: Album, size = a.coverSize ?? 250) =>
  a.id.startsWith("photo:")
    ? a.photo || ""
    : "https://coverartarchive.org/release-group/" + a.id + "/front-" + size;
