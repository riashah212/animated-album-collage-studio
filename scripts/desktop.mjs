import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { homedir } from "node:os";
import { join } from "node:path";

const run = promisify(execFile);
export const supported = ["darwin", "win32"].includes(process.platform);
export const dir = join(
  process.platform === "win32"
    ? process.env.LOCALAPPDATA
    : join(homedir(), "Library", "Application Support"),
  "AfterHoursStudio",
);
const options = { windowsHide: true, timeout: 3000 };
const powershell = join(
  process.env.SystemRoot || "C:\\Windows",
  "System32",
  "WindowsPowerShell",
  "v1.0",
  "powershell.exe",
);
export function windowsCommand(command, execute = run) {
  return execute(
    powershell,
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      "$ErrorActionPreference='Stop'; " + command,
    ],
    options,
  );
}

export async function installed() {
  try {
    if (process.platform === "darwin") {
      const { stdout } = await run(
        "/usr/bin/osascript",
        [
          "-l",
          "JavaScript",
          "-e",
          'ObjC.import("AppKit"); !!$.NSWorkspace.sharedWorkspace.URLForApplicationWithBundleIdentifier("com.spotify.client").js',
        ],
        options,
      );
      return stdout.trim() === "true";
    }
    if (process.platform === "win32") {
      const { stdout } = await windowsCommand(
        `(Test-Path 'Registry::HKEY_CLASSES_ROOT\\spotify\\shell\\open\\command') -or ($null -ne (Get-AppxPackage -Name SpotifyAB.SpotifyMusic))`,
      );
      return stdout.trim().toLowerCase() === "true";
    }
  } catch {
    /* An unavailable system query is not proof of absence. */
  }
  return null;
}

export function openAlbum(uri, platform = process.platform, execute = run) {
  if (!/^spotify:album:[a-zA-Z0-9]{22}$/.test(uri))
    throw Error("Invalid album");
  if (platform === "darwin")
    return execute("/usr/bin/open", ["-b", "com.spotify.client", uri], options);
  if (platform === "win32")
    return windowsCommand("Start-Process -FilePath '" + uri + "'", execute);
  throw Error("Unsupported platform");
}
