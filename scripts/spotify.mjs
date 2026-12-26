// Optional desktop companion. Never expose the signing key to the browser.
import { spotifyServer } from "./spotifyServer.mjs";
import { randomBytes } from "node:crypto";
import { dir, installed, openAlbum, supported } from "./desktop.mjs";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

import { join } from "node:path";
if (!supported) throw Error("The Spotify helper requires macOS or Windows.");
mkdirSync(dir, { recursive: true, mode: 0o700 });
const file = join(dir, "signing-key");
try {
  writeFileSync(file, randomBytes(32), { flag: "wx", mode: 0o600 });
} catch (e) {
  if (e.code !== "EEXIST") throw e;
}
const key = readFileSync(file);
spotifyServer(key, async (uri) => {
  if (process.platform === "win32" && (await installed()) === false)
    throw Error("Spotify unavailable");
  await openAlbum(uri);
}).listen(49372, "127.0.0.1", () =>
  console.log(
    "Animated Album Collage Studio Spotify companion ready on loopback.",
  ),
);
