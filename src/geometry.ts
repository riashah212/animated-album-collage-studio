import type { Album } from "./wall";

// Convert between screen and unrotated source axes for drag and crop offsets.
export function axes(a: Album, x: number, y: number, inverse = false) {
  const angle = a.rotation ?? 0;
  const mirror = a.mirror ? -1 : 1;
  if (!inverse) x *= mirror;
  const turn = inverse ? (360 - angle) % 360 : angle;
  const [dx, dy] =
    turn === 90
      ? [-y, x]
      : turn === 180
        ? [-x, -y]
        : turn === 270
          ? [y, -x]
          : [x, y];
  return [inverse ? dx * mirror : dx, dy];
}
export function framing(a: Album, fit = false) {
  const angle = a.rotation ?? 0,
    side = angle % 180 !== 0;
  const z = fit ? 1 : (a.zoom ?? 1);
  const [x, y] = a.position ?? [50, 50];
  const [dx, dy] = axes(a, (50 - x) * (z - 1), (50 - y) * (z - 1));
  const width = z * 100 + (side ? "cqh" : "cqw"),
    height = z * 100 + (side ? "cqw" : "cqh");
  return {
    width,
    height,
    rotate: angle + "deg",
    scale: a.mirror ? "-1 1" : "1",
    left: "calc(" + (50 + dx) + "% - " + width + " / 2)",
    top: "calc(" + (50 + dy) + "% - " + height + " / 2)",
    objectPosition: fit
      ? "center"
      : a.position
        ? x + "% " + y + "%"
        : (a.focus ?? "center"),
  };
}
