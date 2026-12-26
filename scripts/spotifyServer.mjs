import { createServer } from "node:http";
import { createHmac } from "node:crypto";
export function spotifyServer(key, launch) {
  const sign = (uri) => createHmac("sha256", key).update(uri).digest("hex");
  const valid = (uri) =>
    typeof uri === "string" && /^spotify:album:[a-zA-Z0-9]{22}$/.test(uri);
  let last = 0;
  const server = createServer(async (req, res) => {
    const end = (code, body = "") => {
      res.writeHead(code);
      res.end(body);
    };
    const origin = req.headers.origin || "";
    const editor = /^http:\/\/(localhost|127\.0\.0\.1):(5173|4173)$/.test(
      origin,
    );
    // Lively WebView2 maps a wallpaper folder to a 16-hex-digit HTTPS host.
    // This origin may present a signed album only, never sign or manage links.
    const lively =
      req.url === "/open" && /^https:\/\/[0-9a-f]{16}\.localhost$/.test(origin);
    if (
      req.headers.host !== "127.0.0.1:" + req.socket.localPort ||
      (!editor && !lively && !["null", "file://", ""].includes(origin))
    )
      return end(403);
    res.setHeader("Access-Control-Allow-Origin", origin || "*");
    res.setHeader("Access-Control-Allow-Methods", "POST");
    res.setHeader("Access-Control-Allow-Private-Network", "true");
    if (req.method === "OPTIONS") return end(204);
    if (editor && req.method === "GET" && req.url === "/status")
      return end(200, "collage-spotify-v1");
    if (editor && req.method === "POST" && req.url === "/stop") {
      res.once("finish", () => server.close());
      return end(204);
    }
    if (req.method !== "POST") return end(405);
    try {
      let raw = "";
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 200000) return end(413);
      }
      const data = JSON.parse(raw);
      if (
        req.url === "/sign" &&
        editor &&
        Array.isArray(data) &&
        data.every(valid)
      )
        return end(200, JSON.stringify(data.map(sign)));
      if (
        req.url !== "/open" ||
        !valid(data.uri) ||
        data.signature !== sign(data.uri)
      )
        return end(403);
      if (Date.now() - last < 600) return end(429);
      last = Date.now();
      try {
        await launch(data.uri);
        end(204);
      } catch {
        end(502);
      }
    } catch {
      return end(400);
    }
  });
  return server;
}
