import { spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  copyFileSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { homedir } from "node:os";
import { join, dirname } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { dir, supported, windowsCommand } from "./desktop.mjs";

const entry = join(dir, "spotify.mjs");
const startup =
  process.platform === "win32"
    ? join(
        process.env.APPDATA,
        "Microsoft",
        "Windows",
        "Start Menu",
        "Programs",
        "Startup",
        "Collage Spotify.lnk",
      )
    : join(
        homedir(),
        "Library",
        "LaunchAgents",
        "com.animatedalbumcollage.spotify.plist",
      );

export function loginPlist(node, script) {
  const xml = (s) =>
    s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  return `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>Label</key><string>com.animatedalbumcollage.spotify</string>
<key>ProgramArguments</key><array><string>${xml(node)}</string><string>${xml(script)}</string></array>
<key>RunAtLoad</key><true/>
</dict></plist>`;
}
const quote = (s) => "'" + s.replaceAll("'", "''") + "'";
function hiddenLaunch(node, script) {
  return `Start-Process -WindowStyle Hidden -FilePath ${quote(node)} -ArgumentList ([string][char]34 + ${quote(script)} + [char]34)`;
}
export function shortcutCommand(path, node, script) {
  const command = hiddenLaunch(node, script);
  return `$link=(New-Object -ComObject WScript.Shell).CreateShortcut(${quote(path)}); $link.TargetPath=(Get-Process -Id $PID).Path; $link.Arguments=${quote('-NoProfile -NonInteractive -WindowStyle Hidden -Command "' + command.replaceAll('"', '\\"') + '"')}; $link.WindowStyle=7; $link.Save()`;
}
async function helper(action = "status") {
  try {
    const r = await fetch("http://127.0.0.1:49372/" + action, {
      method: action === "stop" ? "POST" : "GET",
      headers: { Origin: "http://localhost:5173" },
      signal: AbortSignal.timeout(500),
      redirect: "error",
    });
    return action === "stop"
      ? r.status === 204
      : (await r.text()) === "collage-spotify-v1";
  } catch {
    return false;
  }
}
function install() {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  for (const file of ["desktop.mjs", "spotifyServer.mjs", "spotify.mjs"])
    copyFileSync(join(process.cwd(), "scripts", file), join(dir, file));
}
export async function manage(action) {
  if (!supported) return { supported: false };
  if (action === "enable") {
    install();
    mkdirSync(dirname(startup), { recursive: true });
    if (process.platform === "win32")
      await windowsCommand(shortcutCommand(startup, process.execPath, entry));
    else
      writeFileSync(startup, loginPlist(process.execPath, entry), {
        mode: 0o600,
      });
  }
  if (action === "disable") rmSync(startup, { force: true });
  if (action === "start" && !(await helper())) {
    install();
    if (process.platform === "win32")
      await windowsCommand(hiddenLaunch(process.execPath, entry));
    else {
      const child = spawn(process.execPath, [entry], {
        detached: true,
        windowsHide: true,
        stdio: "ignore",
        cwd: dir,
      });
      await new Promise((resolve, reject) =>
        child.once("spawn", resolve).once("error", reject),
      );
      child.unref();
    }
  }
  if (action === "stop" && (await helper())) await helper("stop");
  let running = await helper();
  if (action === "start" || action === "stop") {
    for (let n = 0; n < 20 && running !== (action === "start"); n++) {
      await delay(100);
      running = await helper();
    }
    if (running !== (action === "start")) throw Error("Helper state unchanged");
  }
  return { supported: true, running, login: existsSync(startup) };
}
