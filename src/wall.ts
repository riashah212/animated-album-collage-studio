import type { ExportClock } from "./exportClock";
import { framing } from "./geometry";
import ids from "./spotify.json";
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
  spotifyId?: string;
};
export const effects = [
  "Drifting rows",
  "Drifting columns",
  "Flipping covers",
  "Flip by row",
  "Flip by column",
  "Flip all together",
  "Flip wave",
  "Gentle float",
  "Soft crossfade",
  "Still",
] as const;
export type Settings = {
  movie?: import("./movieDraft").MovieDraft;
  smart?: boolean;
  direction?: "Alternating" | "Left" | "Right" | "Up" | "Down";
  gap?: number;
  radius?: number;
  background?: string;
  layout?: string[];
  uniqueMix?: boolean;
  tiledPhoto?: string;
  effect: (typeof effects)[number];
  cols: number;
  rows: number;
  speed: number;
  eco: boolean;
  spotify: boolean;
  sizing: "auto" | "fit" | "fill";
  preset?: string;
  displayMode: "auto" | "custom";
  target?: { width: number; height: number };
};
// Older local designs may still contain retired controls. Do not re-export them.
export function currentSettings(settings: Settings) {
  const clean = { ...settings };
  for (const key of [
    "locks",
    "caption",
    "textX",
    "textY",
    "textSize",
    "textColor",
  ])
    Reflect.deleteProperty(clean, key);
  // Reject malformed saved values before they reach the grid or frame clock.
  for (const key of ["rows", "cols"] as const) {
    if (!Number.isInteger(clean[key]) || clean[key] < 1 || clean[key] > 12)
      clean[key] = key === "rows" ? 3 : 5;
  }
  if (!Number.isFinite(clean.speed) || clean.speed < 2 || clean.speed > 30)
    clean.speed = 10;
  if (!effects.includes(clean.effect)) clean.effect = "Flipping covers";
  if (
    typeof clean.background !== "string" ||
    !/^#[0-9a-f]{6}$/i.test(clean.background)
  )
    delete clean.background;
  for (const key of ["eco", "spotify", "smart", "uniqueMix"] as const)
    if (typeof clean[key] !== "boolean") delete clean[key];
  if (!["auto", "fit", "fill"].includes(clean.sizing))
    delete (clean as Partial<Settings>).sizing;
  if (!["custom", "auto"].includes(clean.displayMode))
    delete (clean as Partial<Settings>).displayMode;
  if (
    !["Alternating", "Up", "Down", "Left", "Right"].includes(
      clean.direction ?? "",
    )
  )
    delete clean.direction;
  for (const key of ["gap", "radius"] as const) {
    const value = clean[key];
    if (
      value !== undefined &&
      (!Number.isFinite(value) ||
        value < 0 ||
        value > (key === "gap" ? 24 : 60))
    )
      delete clean[key];
  }
  if (
    !Array.isArray(clean.layout) ||
    !clean.layout.every((id) => typeof id === "string")
  )
    delete clean.layout;
  if (
    clean.target &&
    (Math.max(
      clean.target.width / clean.target.height,
      clean.target.height / clean.target.width,
    ) > 8 ||
      ![clean.target.width, clean.target.height].every(
        (n) => Number.isInteger(n) && n >= 100 && n <= 32768,
      ))
  )
    delete clean.target;
  return clean;
}
export const art = (a: Album, size = a.coverSize ?? 250) =>
  a.id.startsWith("photo:")
    ? a.photo || ""
    : "https://coverartarchive.org/release-group/" + a.id + "/front-" + size;
const catalog: Record<string, Record<string, string>> = ids;
export function spotifyAlbumId(a: Album) {
  if (typeof a.spotifyId === "string" && /^[a-zA-Z0-9]{22}$/.test(a.spotifyId))
    return a.spotifyId;
  const candidate =
    catalog[a.artist]?.[
      a.title
        .normalize("NFKD")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "")
    ];
  return typeof candidate === "string" && /^[a-zA-Z0-9]{22}$/.test(candidate)
    ? candidate
    : undefined;
}
export function prepare(a: Album) {
  const frames = { cover: framing(a), contain: framing(a, true) };
  if (a.id.startsWith("photo:"))
    return {
      frames,
      id: a.id,
      title: a.title,
      rotation: a.rotation,
      mirror: a.mirror,
      artist: a.artist,
      fit: a.fit,
      focus: a.focus,
      position: a.position,
      zoom: a.zoom,
      src: a.photo || "",
      uri: "",
      web: a.link || "",
    };
  const id = spotifyAlbumId(a);
  return {
    ...a,
    frames,
    src: art(a),
    uri: id ? "spotify:album:" + id : "",
    web: id ? "https://open.spotify.com/album/" + id : "",
  };
}
// Self-contained: the exported page runs exactly the same scheduler as the preview.
export function mount(
  el: HTMLElement,
  albums: ReturnType<typeof prepare>[],
  s: Settings,
  paused: boolean,
  signatures?: string[],
  clock?: ExportClock,
  desktop?: boolean | null,
  findLink?: (index: number) => void,
) {
  function animate(
    node: Element,
    frames: Keyframe[],
    options: KeyframeAnimationOptions,
  ) {
    const animation = node.animate(frames, options);
    return clock ? clock.track(animation) : animation;
  }
  function playback() {
    paused = el.dataset.paused === "true";
    schedule();
  }
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const capacity = s.cols * s.rows;
  const count = s.smart ? Math.min(capacity, albums.length) : capacity;
  const mosaic = count < capacity;
  const rows = mosaic
    ? Math.max(
        1,
        Math.min(s.rows, Math.round(Math.sqrt((count * s.rows) / s.cols))),
      )
    : s.rows;

  const direction = s.direction ?? "Alternating";
  const reverse = direction === "Left" || direction === "Up";
  let frame = 0,
    disposed = false,
    busy = false,
    next = count;
  const slots: HTMLDivElement[] = [];
  const coordinates: { row: number; col: number }[] = [];
  const gap = Math.min(
    s.gap ?? 1,
    Math.floor(Math.min(el.clientWidth / s.cols, el.clientHeight / s.rows) / 3),
  );
  el.style.gap = gap + "px";
  el.style.backgroundColor =
    "var(--draft-color, " + (s.background ?? "#24191a") + ")";
  el.style.setProperty("--corner", (s.radius ?? 0) + "px");
  el.style.gridTemplateColumns = "repeat(" + s.cols + ",1fr)";
  el.style.gridTemplateRows = "repeat(" + s.rows + ",minmax(0,1fr))";
  function paint(box: HTMLDivElement, index: number) {
    delete box.dataset.unavailable;
    if (index < 0) {
      box.dataset.album = "-1";
      box.dataset.linked = "false";
      box.ondblclick = null;
      box.title =
        el.dataset.editing === "true"
          ? "Add an image to square " + (Number(box.dataset.slot) + 1)
          : "";
      box.textContent = box.title ? "+" : "";
      return;
    }
    const a = albums[index % albums.length];
    const album = !a.id.startsWith("photo:");
    box.dataset.album = String(index % albums.length);
    const img =
      box.querySelector<HTMLImageElement>(":scope > img") ?? new Image();
    box.textContent = a.title;
    box.title = a.title + " — " + a.artist;
    img.alt = box.title;
    img.draggable = false;
    img.decoding = "async";
    const fit = (a.fit ?? s.sizing) === "fit";
    Object.assign(img.style, fit ? a.frames.contain : a.frames.cover);
    img.style.objectFit = fit ? "contain" : "cover";
    const backdrop = fit && a.src ? document.createElement("span") : null;
    function showBackdrop() {
      if (img.parentElement !== box) return;
      if (box.firstChild?.nodeType === Node.TEXT_NODE) box.firstChild.remove();
      if (!backdrop) return;
      backdrop.className = "art-bleed";
      backdrop.style.backgroundImage = 'url("' + img.src + '")';
      box.insertBefore(backdrop, img);
    }
    img.onload = showBackdrop;
    let retried = false;
    img.onerror = () => {
      if (disposed || img.parentElement !== box) return;
      if (
        !retried &&
        album &&
        a.src.startsWith("https://coverartarchive.org/")
      ) {
        retried = true;
        img.src = a.src.replace(
          /front-(250|500)$/,
          a.src.endsWith("250") ? "front-500" : "front-250",
        );
        return;
      }
      box.dataset.unavailable = "true";
      box.style.setProperty("--hue", String((index * 137) % 360));
      backdrop?.remove();
      img.remove();
    };
    if (!a.src && !album) {
      box.dataset.unavailable = "true";
      box.title = a.title + " — Photo unavailable";
    }
    if (a.src) {
      if (img.getAttribute("src") !== a.src) img.src = a.src;
      box.append(img);
      if (img.complete && img.naturalWidth) showBackdrop();
    }
    const enabled = album
      ? s.spotify && (!!a.uri || !!findLink)
      : /^https?:\/\//i.test(a.web);
    box.dataset.linked = String(enabled);
    box.ondblclick =
      enabled && el.dataset.editing !== "true"
        ? () => {
            if (album && !a.uri) {
              findLink?.(index % albums.length);
              return;
            }
            if (!a.uri || (album && desktop === false)) {
              window.open(a.web, "_blank", "noopener,noreferrer");
              return;
            }
            if (!signatures) {
              location.assign(a.uri);
              return;
            }
            function offerWebPlayer() {
              document.getElementById("spotify-fallback")?.remove();
              const link = document.createElement("a");
              link.id = "spotify-fallback";
              link.href = a.web;
              link.textContent = "Open web player";
              link.target = "_blank";
              link.rel = "noopener noreferrer";
              link.style.cssText =
                "position:fixed;z-index:2147483647;bottom:1rem;left:1rem;background:#fac1d1;color:#29191c;padding:12px;border-radius:20px;font:14px system-ui";
              document.body.append(link);
              link.onclick = () => {
                setTimeout(() => link.remove(), 0);
              };
              setTimeout(() => link.remove(), 8000);
            }
            // Plash may open a child WebView even for target=_blank.
            // Only the signed companion can safely send a custom URI to macOS.
            const signature = signatures[index % albums.length];
            if (!signature) {
              window.open(a.web, "_blank", "noopener,noreferrer");
              return;
            }
            fetch("http://127.0.0.1:49372/open", {
              method: "POST",
              body: JSON.stringify({ uri: a.uri, signature }),
              credentials: "omit",
              signal: AbortSignal.timeout(7000),
            })
              .then((r) => {
                if (!r.ok) throw Error();
              })
              .catch(() => {
                // Asynchronous popups can be blocked by a wallpaper host.
                const tab = window.open(a.web, "_blank");
                if (tab) tab.opener = null;
                else offerWebPlayer();
              });
          }
        : null;
  }
  el.replaceChildren();
  if (!albums.length) {
    el.textContent = "Add albums or photos to start";
    return;
  }
  const positions = new Map(albums.map((a, i) => [a.id, i]));
  const layout = s.smart
    ? [...new Set(s.layout?.filter((id) => positions.has(id)))]
    : s.layout;
  const reserved = new Set(layout?.slice(0, count));
  const extras = albums
    .map((_, i) => i)
    .filter((i) => !reserved.has(albums[i].id));
  for (let i = 0; i < count; i++) {
    const box = document.createElement("div");
    slots.push(box);
    const saved = positions.get(layout?.[i] || "") ?? -1;

    coordinates.push({ row: Math.floor(i / s.cols), col: i % s.cols });
    if (mosaic) {
      // Balance variable-width rows across the whole canvas.
      const row = Math.floor((i * rows) / count);
      const start = Math.ceil((row * count) / rows);
      const length = Math.ceil(((row + 1) * count) / rows) - start;
      const col = i - start;
      coordinates[i] = { row, col };
      Object.assign(box.style, {
        position: "absolute",
        left:
          "calc(" +
          (100 * col) / length +
          "% + " +
          (gap * col) / length +
          "px)",
        top: "calc(" + (100 * row) / rows + "% + " + (gap * row) / rows + "px)",
        width:
          "calc(" +
          100 / length +
          "% - " +
          (gap * (length - 1)) / length +
          "px)",
        height:
          "calc(" + 100 / rows + "% - " + (gap * (rows - 1)) / rows + "px)",
      });
    }
    box.draggable = el.dataset.editing === "true";
    if (box.draggable) {
      box.tabIndex = 0;
      box.setAttribute("role", "button");
      box.setAttribute("aria-haspopup", "dialog");
    }
    box.dataset.slot = String(i);
    paint(
      box,
      saved >= 0
        ? saved
        : (extras.shift() ?? (s.uniqueMix || s.smart ? -1 : i)),
    );
    el.append(box);
  }
  function stopped() {
    return (
      s.effect === "Still" ||
      disposed ||
      paused ||
      (!clock &&
        (document.hidden ||
          (motion.matches && el.dataset.paused === undefined))) ||
      albums.length < 2
    );
  }
  function schedule() {
    cancelAnimationFrame(frame);
    const hold = stopped();
    if (clock) {
      if (!hold && !busy) void flip();
      return;
    }
    for (const animation of el.getAnimations({ subtree: true })) {
      if (hold && animation.playState === "running") {
        // Pin the frame now rather than waiting for the compositor's next tick.
        const time = animation.currentTime;
        animation.pause();
        if (time !== null) animation.currentTime = time;
      } else if (!hold && animation.playState === "paused") animation.play();
    }
    if (!hold && !busy) frame = requestAnimationFrame(flip);
  }
  // Sample without replacement so every area gets a turn. Prefer a different
  // row and column, even across the boundary between two passes.
  let remaining: number[] = [],
    last = -1,
    line = 0;
  function randomSlot() {
    if (!remaining.length) remaining = slots.map((_, i) => i);
    const scattered = remaining.filter(
      (i) =>
        i % s.cols !== last % s.cols &&
        Math.floor(i / s.cols) !== Math.floor(last / s.cols),
    );
    const other = remaining.filter((i) => i !== last);
    const pool = scattered.length
      ? scattered
      : other.length
        ? other
        : remaining;
    last = pool[Math.floor(Math.random() * pool.length)];
    remaining.splice(remaining.indexOf(last), 1);
    return slots[last];
  }
  // Plan every lane from the same snapshot, reserving unseen covers only once.
  async function transition() {
    const single = s.effect === "Flipping covers";
    const byLine = s.effect === "Flip by row" || s.effect === "Flip by column";
    const horizontal =
      byLine || direction === "Alternating"
        ? s.effect !== "Drifting columns" && s.effect !== "Flip by column"
        : direction === "Left" || direction === "Right";
    const laneCount = horizontal ? rows : Math.ceil(count / rows);
    const activeLine = byLine ? line++ % laneCount : 0;
    const drift =
      s.effect === "Drifting rows" || s.effect === "Drifting columns";
    const wave = s.effect === "Flip wave";
    const visible = new Set(slots.map((box) => Number(box.dataset.album)));

    visible.delete(-1);
    const lanes = Array.from({ length: drift ? laneCount : 1 }, (_, lane) => {
      const selectedLine = byLine ? activeLine : lane;
      const targets = single
        ? [randomSlot()]
        : drift || byLine
          ? slots.filter((_, i) =>
              horizontal
                ? coordinates[i].row === selectedLine
                : coordinates[i].col === selectedLine,
            )
          : [...slots];
      const backwards =
        reverse || (direction === "Alternating" && lane % 2 === 1);
      if (backwards) targets.reverse();
      if (!targets.length) return null;
      const previous = targets.map((b) => Number(b.dataset.album));
      let incoming = previous[previous.length - 1];
      if (
        !s.uniqueMix &&
        !s.smart &&
        // Repeats are needed only when there are fewer images than tiles.
        // On an exact fit, flip the same face rather than duplicating a neighbor.
        albums.length < slots.length &&
        targets.length === 1 &&
        visible.size === albums.length
      ) {
        // With no spare cover, change just this slot, not a second visible tile.
        incoming =
          (previous[0] + 1 + Math.floor(Math.random() * (albums.length - 1))) %
          albums.length;
      }
      if (visible.size < albums.length) {
        while (visible.has(next % albums.length)) next++;
        incoming = next++ % albums.length;
        visible.add(incoming);
        if (albums[incoming].src) {
          const img = new Image();
          img.src = albums[incoming].src;
          void img.decode().catch(() => {});
        }
      }
      return {
        backwards,
        targets,
        incoming,
        // Staggered wave tiles cannot borrow a cover still visible elsewhere.
        replacements:
          (s.uniqueMix || s.smart) && wave
            ? previous.map((old, i) => {
                if (i === 0)
                  return visible.has(incoming) && !previous.includes(incoming)
                    ? incoming
                    : old;
                if (visible.size === albums.length) return old;
                while (visible.has(next % albums.length)) next++;
                const fresh = next++ % albums.length;
                visible.add(fresh);
                return fresh;
              })
            : [incoming, ...previous],
      };
    });
    if (stopped()) return;
    await Promise.all(
      lanes.map(async (plan) => {
        if (!plan) return;
        const { backwards, targets, incoming, replacements } = plan;
        const duration = s.speed * 1000 * (s.eco ? 2 : 1);
        if (drift && !mosaic) {
          const first = targets[0];
          const entering = document.createElement("div");
          paint(entering, incoming);
          const sign = backwards ? -1 : 1;
          const dx = horizontal ? sign * (first.offsetWidth + gap) : 0;
          const dy = horizontal ? 0 : sign * (first.offsetHeight + gap);
          Object.assign(entering.style, {
            position: "absolute",
            left: first.offsetLeft - dx + "px",
            top: first.offsetTop - dy + "px",
            width: first.offsetWidth + "px",
            height: first.offsetHeight + "px",
          });
          el.append(entering);
          const animations = [entering, ...targets].map((b) =>
            animate(
              b,
              [
                { transform: "translate(0,0)" },
                { transform: "translate(" + dx + "px," + dy + "px)" },
              ],
              {
                duration,
                easing: "linear",
                fill: "forwards",
              },
            ),
          );
          await Promise.all(animations.map((a) => a.finished.catch(() => {})));
          if (!disposed) targets.forEach((b, i) => paint(b, replacements[i]));
          animations.forEach((a) => a.cancel());
          entering.remove();
          return;
        }
        await Promise.all(
          targets.map(async (box, i) => {
            const span = Math.max(1, s.rows + s.cols - 2);
            const delay = wave
              ? (duration * 0.55 * (Math.floor(i / s.cols) + (i % s.cols))) /
                span
              : 0;
            const half = wave ? duration * 0.225 : duration * 0.5;
            if (drift) {
              const nextBox = document.createElement("div");
              paint(nextBox, replacements[i]);
              Object.assign(nextBox.style, {
                position: "absolute",
                inset: "0",
                background: s.background ?? "#24191a",
                pointerEvents: "none",
                containerType: "size",
              });
              box.append(nextBox);
              const shift =
                (horizontal ? "translateX(" : "translateY(") +
                (backwards ? 100 : -100) +
                "%)";
              await animate(
                nextBox,
                [{ transform: shift }, { transform: "none" }],
                {
                  duration,
                  easing: "linear",
                },
              ).finished.catch(() => {});
              if (!disposed) paint(box, replacements[i]);
            } else if (
              s.effect === "Soft crossfade" ||
              s.effect === "Gentle float"
            ) {
              const incoming = document.createElement("div");
              paint(incoming, replacements[i]);
              Object.assign(incoming.style, {
                position: "absolute",
                inset: "0",
                pointerEvents: "none",
                background: s.background ?? "#24191a",
                display: "grid",
                placeItems: "center",
              });
              box.append(incoming);
              const float = s.effect === "Gentle float";
              const fitted =
                incoming.querySelector("img")?.style.objectFit === "contain";
              const overlay = animate(
                incoming,
                [
                  {
                    opacity: 0,
                    transform: float
                      ? fitted
                        ? "translateY(3%) scale(.94)"
                        : "translateY(10%) scale(1.12)"
                      : "none",
                  },
                  { opacity: 1, transform: "none" },
                ],
                { duration, easing: "linear", fill: "forwards" },
              );
              const outgoing = box.querySelector(":scope > img");
              if (float && outgoing)
                animate(
                  outgoing,
                  [
                    { transform: "none" },
                    {
                      transform:
                        box.querySelector("img")?.style.objectFit === "contain"
                          ? "translateY(-3%) scale(.94)"
                          : "translateY(-8%) scale(1.17)",
                    },
                  ],
                  { duration },
                );
              await overlay.finished.catch(() => {});
              if (!disposed) paint(box, replacements[i]);
              overlay.cancel();
            } else {
              const axis =
                direction === "Alternating"
                  ? s.effect === "Flip by row"
                    ? "rotateX"
                    : "rotateY"
                  : horizontal
                    ? "rotateY"
                    : "rotateX";
              await animate(
                box,
                [
                  { transform: axis + "(0deg)" },
                  { transform: axis + (reverse ? "(-90deg)" : "(90deg)") },
                ],
                { delay, duration: half, easing: "ease-in" },
              ).finished.catch(() => {});
              if (disposed) return;
              paint(box, replacements[i]);
              await animate(
                box,
                [
                  { transform: axis + (reverse ? "(90deg)" : "(-90deg)") },
                  { transform: axis + "(0deg)" },
                ],
                { duration: half, easing: "ease-out" },
              ).finished.catch(() => {});
            }
          }),
        );
      }),
    );
  }
  async function flip() {
    if (stopped()) return;
    busy = true;
    try {
      await transition();
    } finally {
      busy = false;
      schedule();
    }
  }
  el.addEventListener("playback", playback);
  document.addEventListener("visibilitychange", schedule);
  motion.addEventListener("change", schedule);
  schedule();
  return () => {
    disposed = true;
    for (const animation of el.getAnimations({ subtree: true }))
      animation.cancel();
    el.removeEventListener("playback", playback);
    cancelAnimationFrame(frame);
    document.removeEventListener("visibilitychange", schedule);
    motion.removeEventListener("change", schedule);
  };
}
