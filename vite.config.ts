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
  server.middlewares.use("/catalog", async (req, res) => {
    const params = new URL(req.url || "/", "http://localhost").searchParams;
    const query = params.get("query");
    const limit = params.get("limit") === "100" ? 100 : 24;
    const key = limit + ":" + query;
    res.setHeader("Content-Type", "application/json");
    if (req.method !== "GET" || !query || query.length > 512) {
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
        "https://musicbrainz.org/ws/2/release-group/?fmt=json&limit=" +
          limit +
          "&query=" +
          encodeURIComponent(query),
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
      const body = await upstream.text();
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
