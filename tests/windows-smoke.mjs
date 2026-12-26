// Exercise the real Windows launch and shortcut paths without changing login settings.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

assert.equal(process.platform, "win32", "Run this smoke test on Windows");
const root = mkdtempSync(join(tmpdir(), "Collage O'Brien "));
process.env.APPDATA = join(root, "Roaming");
process.env.LOCALAPPDATA = join(root, "Local");
const { manage } = await import("../scripts/helperManager.mjs");
const { installed, windowsCommand } = await import("../scripts/desktop.mjs");
assert.equal(
  (await manage("status")).running,
  false,
  "Stop your existing helper before testing",
);
try {
  assert.equal(
    typeof (await installed()),
    "boolean",
    "Spotify detection failed",
  );
  assert.equal((await manage("start")).running, true);
  assert.equal((await manage("stop")).running, false);
  assert.equal((await manage("enable")).login, true);
  // Invoke the temporary shortcut just as Explorer would at sign-in.
  await windowsCommand(
    `Start-Process -FilePath (Join-Path $env:APPDATA 'Microsoft\\Windows\\Start Menu\\Programs\\Startup\\Collage Spotify.lnk')`,
  );
  for (let i = 0; i < 40 && !(await manage("status")).running; i++)
    await delay(250);
  assert.equal(
    (await manage("status")).running,
    true,
    "Startup shortcut failed",
  );
  assert.equal((await manage("disable")).login, false);
} finally {
  await manage("stop");
  rmSync(root, { recursive: true, force: true, maxRetries: 5 });
}
