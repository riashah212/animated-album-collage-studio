import { art, type Album } from "./wall";
import { fetchArtwork } from "./exportImages";

export type Bounds = { x: number; y: number; width: number; height: number };
export type MovieOptions = {
  gap: number;
  radius: number;
  color: string;
  aspect: number;
  fit: "fit" | "fill";
  layout: "smart" | "grid";
  motion: boolean;
  perScene: number;
  seconds: number;
  transition: "Dissolve" | "Slide" | "Cut";
  resolution: number;
  volume: number;
};
export const movieDefaults: MovieOptions = {
  gap: 2,
  radius: 0,
  color: "",
  aspect: 0,
  fit: "fill",
  layout: "smart",
  motion: false,
  perScene: 6,
  seconds: 5,
  transition: "Dissolve",
  resolution: 1280,
  volume: 0.65,
};

// Spread the remainder across scenes instead of repeating photos or leaving holes.
export function scenes(items: Album[], size: number) {
  const count = Math.ceil(items.length / size);
  return Array.from({ length: count }, (_, i) =>
    items.slice(
      Math.round((i * items.length) / count),
      Math.round(((i + 1) * items.length) / count),
    ),
  );
}
export function movieSize(ratio: number, limit: number) {
  const even = (value: number) => Math.max(2, 2 * Math.round(value / 2));
  return ratio >= 1
    ? [limit, even(limit / ratio)]
    : [even(limit * ratio), limit];
}
export function timeLabel(seconds: number) {
  const t = Math.floor(seconds);
  return Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0");
}

