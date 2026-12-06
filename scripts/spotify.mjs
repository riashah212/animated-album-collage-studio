// Optional macOS companion. Never expose the signing key to the browser.
import { createServer } from "node:http";
import { createHmac, randomBytes } from "node:crypto";
import { execFile } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
if (process.platform !== "darwin")
  throw Error("This optional companion requires macOS.");
const dir = join(
  homedir(),
  "Library",
  "Application Support",
  "AfterHoursStudio",
);
mkdirSync(dir, { recursive: true, mode: 0o700 });
const file = join(dir, "signing-key");
try {
  writeFileSync(file, randomBytes(32), { flag: "wx", mode: 0o600 });
} catch (e) {
  if (e.code !== "EEXIST") throw e;
}
const key = readFileSync(file);
const sign = (uri) => createHmac("sha256", key).update(uri).digest("hex");
const valid = (uri) =>
  typeof uri === "string" &&
  /^spotify:(album:[a-zA-Z0-9]{22}|search:[A-Za-z0-9%_.!~*'()-]{1,900})$/.test(
    uri,
  );
let last = 0;
createServer(async (req, res) => {
  const end = (code, body = "") => {
    res.writeHead(code);
    res.end(body);
  };
  const origin = req.headers.origin || "";
  const editor = /^http:\/\/(localhost|127\.0\.0\.1):(5173|4173)$/.test(origin);
  if (
    req.headers.host !== "127.0.0.1:49372" ||
    (!editor && !["null", "file://", ""].includes(origin))
  )
    return end(403);
  res.setHeader("Access-Control-Allow-Origin", origin || "*");
  res.setHeader("Access-Control-Allow-Methods", "POST");
  res.setHeader("Access-Control-Allow-Private-Network", "true");
  if (req.method === "OPTIONS") return end(204);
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
    execFile("/usr/bin/open", ["-b", "com.spotify.client", data.uri], (err) =>
      end(err ? 502 : 204),
    );
  } catch {
    return end(400);
  }
}).listen(49372, "127.0.0.1", () =>
  console.log("Animated Album Collage Studio Spotify companion ready on loopback."),
);
