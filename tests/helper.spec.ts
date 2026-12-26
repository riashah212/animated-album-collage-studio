import { test, expect } from "@playwright/test";
import { installed, openAlbum } from "../scripts/desktop.mjs";
import { loginPlist, shortcutCommand } from "../scripts/helperManager.mjs";

test("login setup quotes paths and dispatches only album URIs", () => {
  const uri = "spotify:album:5nozPsVrPay3O2qGOd1pZg";
  const capture = (file: string, args: string[]) => ({ file, args });
  expect(openAlbum(uri, "win32", capture).args.at(-1)).toContain(
    "Start-Process -FilePath '" + uri + "'",
  );
  expect(openAlbum(uri, "darwin", capture).args).toEqual([
    "-b",
    "com.spotify.client",
    uri,
  ]);
  expect(() => openAlbum(uri + ";extra", "win32", capture)).toThrow();
  expect(loginPlist("/A&B/node", "/Test Space/a")).toContain("A&amp;B");
  const cmd = shortcutCommand(
    "test.lnk",
    "C:\\Program Files\\node.exe",
    "C:\\O'Brien\\helper.mjs",
  );
  expect(cmd).toContain("WindowStyle Hidden");
  expect(cmd).toContain("O''''Brien");
});
test("only the same-origin local editor can manage the helper", async ({
  request,
}) => {
  for (const origin of [
    "https://example.org",
    "null",
    "http://localhost:5173",
  ]) {
    const res = await request.post("/spotify-helper", {
      headers: { Origin: origin, "X-Collage-Action": "status" },
    });
    expect(res.status()).toBe(403);
  }
});
test("helper and start at login are independent, opt-in controls", async ({
  page,
}) => {
  let running = false,
    login = false;
  await page.route("**/spotify-helper", (route) => {
    const action = route.request().headers()["x-collage-action"];
    if (action === "start" || action === "stop") running = action === "start";
    if (action === "enable" || action === "disable")
      login = action === "enable";
    return route.fulfill({ json: { supported: true, running, login } });
  });
  await page.goto("/");
  const box = page.getByLabel("Start at login");
  await expect(box).not.toBeChecked();
  await page.getByRole("button", { name: "Start helper" }).click();
  await box.check();
  await page.getByRole("button", { name: "Stop helper" }).click();
  await expect(
    page.getByRole("button", { name: "Start helper" }),
  ).toBeVisible();
  await expect(box).toBeChecked();
  await box.uncheck();
  await expect(box).not.toBeChecked();
});

test("Lively WebView2 can open signed albums but cannot manage the helper", async () => {
  const { spotifyServer } = await import("../scripts/spotifyServer.mjs");
  const opened: string[] = [];
  const server = spotifyServer(Buffer.alloc(32), async (uri: string) => {
    opened.push(uri);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const base = "http://127.0.0.1:" + server.address().port;
    const editor = "http://localhost:5173",
      wallpaper = "https://0123456789abcdef.localhost";
    const uri = "spotify:album:5nozPsVrPay3O2qGOd1pZg";
    const post = (origin: string, path: string, data: unknown) =>
      fetch(base + path, {
        method: "POST",
        headers: { Origin: origin },
        body: JSON.stringify(data),
      });
    const [signature] = await (await post(editor, "/sign", [uri])).json();
    const preflight = await fetch(base + "/open", {
      method: "OPTIONS",
      headers: {
        Origin: wallpaper,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Private-Network": "true",
      },
    });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("access-control-allow-origin")).toBe(
      wallpaper,
    );
    expect(preflight.headers.get("access-control-allow-private-network")).toBe(
      "true",
    );
    for (const path of ["/stop", "/sign", "/status"])
      expect((await post(wallpaper, path, [uri])).status).toBe(403);
    for (const origin of [
      wallpaper + ".example.org",
      "https://example.localhost",
      "http://0123456789abcdef.localhost",
    ])
      expect((await post(origin, "/open", { uri, signature })).status).toBe(
        403,
      );
    expect(
      (await post(wallpaper, "/open", { uri, signature: "wrong" })).status,
    ).toBe(403);
    expect((await post(wallpaper, "/open", { uri, signature })).status).toBe(
      204,
    );
    expect(opened).toEqual([uri]);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

for (const allowed of [false, true]) {
  test(
    "Lively-style HTML export with local network access: " + allowed,
    async ({ page, context }, info) => {
      const { spotifyServer } = await import("../scripts/spotifyServer.mjs");
      const opened: string[] = [];
      const server = spotifyServer(Buffer.alloc(32), async (uri: string) => {
        opened.push(uri);
      });
      await new Promise<void>((resolve) =>
        server.listen(0, "127.0.0.1", resolve),
      );
      try {
        const base = "http://127.0.0.1:" + server.address().port;
        const origin = "https://0123456789abcdef.localhost";
        await page.emulateMedia({ reducedMotion: "reduce" });
        await page.route("**/spotify-installed", (r) =>
          r.fulfill({ json: true }),
        );
        await page.route("https://coverartarchive.org/**", (r) => r.abort());
        await page.route("http://127.0.0.1:49372/sign", async (r) => {
          const response = await fetch(base + "/sign", {
            method: "POST",
            headers: { Origin: "http://localhost:4173" },
            body: r.request().postData(),
          });
          await r.fulfill({ json: await response.json() });
        });
        await page.goto("/");
        const download = page.waitForEvent("download");
        await page.getByRole("button", { name: "Export HTML" }).click();
        const file = info.outputPath("index.html");
        await (await download).saveAs(file);
        const { readFile } = await import("node:fs/promises");
        const html = (await readFile(file, "utf8")).replace(
          "http://127.0.0.1:49372/open",
          base + "/open",
        );
        await context.grantPermissions(
          allowed ? ["local-network-access"] : [],
          { origin },
        );
        await page.route(origin + "/index.html", (r) =>
          r.fulfill({ body: html, contentType: "text/html" }),
        );
        await page.goto(origin + "/index.html");
        await page.evaluate(() => {
          window.open = (url) => {
            document.body.dataset.web = String(url);
            return null;
          };
        });
        await page.locator("[data-slot]").first().dblclick();
        if (allowed) {
          await expect
            .poll(() => opened)
            .toEqual(["spotify:album:4vXt6IpMcSnqonljffWlMI"]);
        } else {
          await expect(
            page.getByRole("link", { name: "Open web player" }),
          ).toHaveAttribute(
            "href",
            "https://open.spotify.com/album/4vXt6IpMcSnqonljffWlMI",
          );
          expect(opened).toEqual([]);
        }
      } finally {
        server.closeAllConnections();
        server.close();
      }
    },
  );
}

test("mobile export labels and Spotify settings reflect the actual destination", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.route("**/spotify-installed", (route) =>
    route.fulfill({ json: false }),
  );
  await page.route("**/spotify-helper", (route) =>
    route.fulfill({ json: { supported: true, running: true, login: false } }),
  );
  await page.route("https://coverartarchive.org/**", (route) => route.abort());
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Export HTML" }),
  ).toHaveAccessibleDescription("Interactive wallpaper");
  await expect(
    page.getByRole("button", { name: "Export media" }),
  ).toHaveAccessibleDescription("Image, GIF or video");
  await page.getByRole("link", { name: /Spotify settings/ }).click();
  await expect(page.locator("#spotify-links")).toBeInViewport();
  await expect(page.locator(".helper-panel")).toContainText(
    "New exports open in the web player.",
  );
  await page.getByRole("switch", { name: "Open albums in Spotify" }).click();
  await expect(page.locator("#spotify-help")).toContainText(
    "Album links are off",
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
});

test("Windows detects Spotify without requiring the AppX PowerShell module", async () => {
  for (const found of [true, false]) {
    const execute = async (_file: string, args: string[]) => {
      const command = args.at(-1)!;
      if (command.includes("Get-AppxPackage")) throw Error("AppX unavailable");
      expect(command).toContain("HKEY_CLASSES_ROOT");
      expect(command).toContain("SpotifyAB.SpotifyMusic_");
      return { stdout: found ? "True\r\n" : "False\r\n" };
    };
    expect(await installed("win32", execute)).toBe(found);
  }
  expect(
    await installed("win32", async () => {
      throw Error("timeout");
    }),
  ).toBeNull();
});
