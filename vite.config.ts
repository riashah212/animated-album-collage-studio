import { releaseLink } from "./scripts/albumLinks.mjs";
import { installed, supported } from "./scripts/desktop.mjs";
import { manage } from "./scripts/helperManager.mjs";
import pkg from "./package.json" with { type: "json" };
import react from "@vitejs/plugin-react";
import { defineConfig, type Connect } from "vite";
import tailwind from "@tailwindcss/vite";

// Never forward credentials, query strings, or non-GitHub remote addresses.
function githubContact() {
  const configured = process.env.MUSICBRAINZ_GITHUB_URL;
  if (configured) {
    if (
      !/^https:\/\/github\.com\/[a-z0-9-]+(?:\/[a-z0-9_.-]+)?\/?$/i.test(
        configured,
      )
    )
      throw new Error(
        "MUSICBRAINZ_GITHUB_URL must be a public GitHub profile or repository URL",
      );
    return configured;
  }
  return "https://github.com/riashah212";
}

function catalog(server: { middlewares: Connect.Server }) {
  const userAgent = `AnimatedAlbumCollageStudio/${pkg.version} (${githubContact()})`;
  let available = 0;
  const cache = new Map<string, string>();
  server.middlewares.use("/spotify-helper", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json");
    const host = req.headers.host ?? "";
    const action = req.headers["x-collage-action"];
    if (
      !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
        req.socket.remoteAddress ?? "",
      ) ||
      !/^(localhost|127\.0\.0\.1):(5173|4173)$/.test(host) ||
      req.method !== "POST" ||
      req.headers.origin !== "http://" + host ||
      typeof action !== "string" ||
      !["status", "start", "stop", "enable", "disable"].includes(action)
    ) {
      res.writeHead(403).end();
      return;
    }
    try {
      res.end(JSON.stringify(await manage(action)));
    } catch {
      res.writeHead(500).end();
    }
  });
  let detection: Promise<string> | undefined;
  let checkedAt = 0;
  server.middlewares.use("/spotify-installed", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json");
    if (
      req.method !== "GET" ||
      !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
        req.socket.remoteAddress ?? "",
      ) ||
      !supported
    )
      return res.end("null");
    if (!detection || Date.now() - checkedAt > 15000) {
      checkedAt = Date.now();
      detection = installed().then((value) => JSON.stringify(value));
    }
    void detection.then((result) => res.end(result));
  });
  server.middlewares.use("/catalog", async (req, res) => {
    const params = new URL(req.url || "/", "http://localhost").searchParams;
    const query = params.get("query");
    const limit = params.get("limit") === "100" ? 100 : 24;
    const group = params.get("group");
    const key = group ? "group:" + group : limit + ":" + query;
    res.setHeader("Content-Type", "application/json");
    if (
      req.method !== "GET" ||
      (group !== null
        ? !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(group)
        : !query || query.length > 512)
    ) {
      res.writeHead(400).end();
      return;
    }
    const hit = cache.get(key);
    if (hit) {
      res.end(hit);
      return;
    }
    if (Date.now() < available) {
      res
        .writeHead(429, {
          "Retry-After": String(Math.ceil((available - Date.now()) / 1000)),
        })
        .end();
      return;
    }
    available = Date.now() + 1200;
    try {
      const upstream = await fetch(
        group
          ? "https://musicbrainz.org/ws/2/release?release-group=" +
              group +
              "&inc=url-rels&limit=100&fmt=json"
          : "https://musicbrainz.org/ws/2/release-group/?fmt=json&limit=" +
              limit +
              "&query=" +
              encodeURIComponent(query!),
        {
          headers: {
            "User-Agent": userAgent,
          },
          signal: AbortSignal.timeout(10000),
        },
      );
      if (!upstream.ok) {
        const retry = upstream.headers.get("retry-after");
        if (upstream.status === 429 || upstream.status === 503) {
          const until =
            retry && /^\d+$/.test(retry)
              ? Date.now() + Number(retry) * 1000
              : Date.parse(retry ?? "");
          // Share upstream cooldowns across every tab using this proxy.
          available = Math.max(
            available,
            Date.now() + 1250,
            Number.isFinite(until) ? until : 0,
          );
        }
        if (retry) res.setHeader("Retry-After", retry);
        res.writeHead(upstream.status).end();
        return;
      }
      const body = group
        ? JSON.stringify({
            spotifyId: releaseLink((await upstream.json()).releases),
          })
        : await upstream.text();
      if (cache.size >= 100) cache.clear();
      cache.set(key, body);
      res.end(body);
    } catch {
      res.writeHead(503).end();
    }
  });
}
export default defineConfig({
  plugins: [
    react(),
    tailwind(),
    {
      name: "musicbrainz-catalog",
      configureServer: catalog,
      configurePreviewServer: catalog,
    },
  ],
  server: { strictPort: true },
});
