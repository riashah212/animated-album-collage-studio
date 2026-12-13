import type { Album } from "./wall";
import { movieDefaults, type MovieOptions } from "./scenes";
import { restoreLibrary } from "./Studio";

// Only references and per-occurrence edits go into project storage, never blob URLs.
type Clip = Pick<
  Album,
  "id" | "rotation" | "position" | "zoom" | "fit" | "mirror" | "focus"
>;
export type MovieDraft = {
  known: string[];
  clips: Clip[];
  options: MovieOptions;
  source: "all" | "photos";
};
export type MovieEdit = {
  timeline: Album[];
  options: MovieOptions;
  source: "all" | "photos";
};
export function snapshot(edit: MovieEdit, library: Album[]): MovieDraft {
  return {
    known: library.map((a) => a.id),
    source: edit.source,
    options: edit.options,
    clips: edit.timeline.map(
      ({ id, rotation, position, zoom, fit, mirror, focus }) => ({
        id,
        rotation,
        position,
        zoom,
        fit,
        mirror,
        focus,
      }),
    ),
  };
}
export function openMovie(library: Album[], saved?: MovieDraft): MovieEdit {
  const initial: MovieEdit = {
    timeline: library,
    options: movieDefaults,
    source: "all",
  };
  if (!saved || !Array.isArray(saved.known) || !Array.isArray(saved.clips))
    return initial;
  const map = new Map(library.map((a) => [a.id, a]));
  const known = new Set(saved.known);
  const timeline = saved.clips.flatMap((clip) => {
    const a = map.get(clip?.id);
    if (!a) return [];
    const { rotation, position, zoom, fit, mirror, focus } = clip;
    const [clean] = restoreLibrary([
      { ...a, rotation, position, zoom, fit, mirror: mirror === true, focus },
    ]);
    return [{ ...clean, photo: a.photo }];
  });
  const added = library.filter((a) => !known.has(a.id));
  const options = { ...movieDefaults };
  const o = saved.options;
  if (o) {
    if ([1, 2, 3, 4, 6, 8, 9, 12].includes(o.perScene))
      options.perScene = o.perScene;
    if (Number.isInteger(o.seconds) && o.seconds >= 2 && o.seconds <= 15)
      options.seconds = o.seconds;
    if (["Cut", "Slide", "Dissolve"].includes(o.transition))
      options.transition = o.transition;
    if ([854, 1280, 1920].includes(o.resolution))
      options.resolution = o.resolution;
    if (Number.isFinite(o.volume) && o.volume >= 0 && o.volume <= 1)
      options.volume = o.volume;
    if (Number.isFinite(o.gap) && o.gap >= 0 && o.gap <= 24)
      options.gap = o.gap;
    if (Number.isFinite(o.radius) && o.radius >= 0 && o.radius <= 60)
      options.radius = o.radius;
    if (/^#[a-f0-9]{6}$/i.test(o.color)) options.color = o.color;
    if ([0, 16 / 9, 9 / 16, 1, 4 / 5, 4 / 3].includes(o.aspect))
      options.aspect = o.aspect;
    if (o.fit === "fit") options.fit = o.fit;
    if (o.layout === "grid") options.layout = o.layout;
    if (o.motion === true) options.motion = true;
  }
  return {
    timeline: [...timeline, ...added],
    options,
    source:
      saved.source === "photos" &&
      library.some((a) => a.id.startsWith("photo:"))
        ? "photos"
        : "all",
  };
}
