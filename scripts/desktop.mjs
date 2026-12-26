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
    // Cold Windows PowerShell starts can exceed three seconds.
    { ...options, timeout: 15000 },
  );
}

export async function installed(platform = process.platform, execute = run) {
  try {
    if (platform === "darwin") {
      const { stdout } = await execute(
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
    if (platform === "win32") {
      // Check classic and per-user Store registrations without loading AppX.
      const { stdout } = await windowsCommand(
        String.raw`
          $classic = Test-Path -LiteralPath 'Registry::HKEY_CLASSES_ROOT\spotify\shell\open\command'
          $packages = 'HKCU:\Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppModel\Repository\Packages'
          $classic -or (Test-Path -Path "$packages\SpotifyAB.SpotifyMusic_*")
        `,
        execute,
      );
      const result = stdout.trim().toLowerCase();
      if (result === "true" || result === "false") return result === "true";
      throw Error("Unexpected Windows Spotify detection output");
    }
  } catch (error) {
    if (process.env.CI) console.warn("Spotify detection failed:", error);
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
