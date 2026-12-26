import { test, expect, type Page } from "@playwright/test";
const movie = (p: Page) => p.locator("dialog.movie");
const open = async (p: Page) =>
  p.getByRole("button", { name: "Video mode" }).click();
const edit = async (p: Page) =>
  p.getByRole("button", { name: "Edit", exact: true }).click();
const stored = (p: Page) =>
  p.evaluate(() => JSON.parse(localStorage.getItem("after-hours-v1")!));
test.beforeEach(async ({ page }) => {
  await page.route("https://coverartarchive.org/**", (r) => r.abort());
  await page.route("**/catalog?**", (r) => r.abort());
  await page.goto("/");
  // The initial save runs in a React effect, after navigation can finish.
  await expect
    .poll(async () => (await stored(page))?.albums?.length ?? 0, {
      message: "Wait for the initial album library to be saved",
    })
    .toBeGreaterThan(0);
});
test("opening and closing video without editing preserves wallpaper redo", async ({
  page,
}) => {
  await page.getByLabel("Increase columns").click();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await open(page);
  await movie(page).getByText("Close", { exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Redo", exact: true }),
  ).toBeEnabled();
});
test("a movie can be redone after undoing its first import", async ({
  page,
}) => {
  await page.getByText("Clear all", { exact: true }).click();
  await page.getByText("Start fresh").click();
  const image = await page.locator("h1").screenshot();
  await open(page);
  const m = movie(page);
  await m
    .locator('input[accept="image/*"]')
    .setInputFiles({ name: "one.png", mimeType: "image/png", buffer: image });
  await m.getByTitle("Undo video edit").click();
  await expect(m.getByText("Add photos to start your movie.")).toBeVisible();
  await m.getByTitle("Redo video edit").click({ timeout: 2500 });
  await expect(m.locator(".clip-hit")).toHaveCount(1);
});
test("photos only preserves interspersed album positions and hidden clips", async ({
  page,
}) => {
  const buffer = await page.locator("h1").screenshot();
  await open(page);
  const m = movie(page);
  await m
    .locator('input[accept="image/*"]')
    .setInputFiles({ name: "one.png", mimeType: "image/png", buffer });
  await m.locator(".clip-hit").first().click();
  await page
    .getByRole("dialog", { name: "Edit image" })
    .getByText("Apply")
    .click();
  await m.getByLabel("Include in video").selectOption("all");
  await expect(m.locator(".clip-hit").first()).toHaveAttribute(
    "title",
    /^Born to Die/,
  );
  await m.getByLabel("Include in video").selectOption("photos");
  await m.locator(".clip-hit").first().click();
  const dialog = page.getByRole("dialog", { name: "Edit image" });
  await dialog.getByText("Replace", { exact: true }).click();
  await dialog.getByLabel("Search for a replacement").fill("channel ORANGE");
  await dialog
    .getByTitle("Replace this tile with channel ORANGE", { exact: true })
    .click();
  await expect(m.getByText(/19 images/)).toBeVisible();
});
test("video scrub displays the actual transition when paused", async ({
  page,
}) => {
  const files = await page.evaluate(() =>
    ["red", "blue"].map((color) => {
      const c = document.createElement("canvas");
      c.width = c.height = 50;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 50, 50);
      return c.toDataURL().split(",")[1];
    }),
  );
  await open(page);
  const m = movie(page);
  await m.locator('input[accept="image/*"]').setInputFiles(
    files.map((b, i) => ({
      name: i + ".png",
      mimeType: "image/png",
      buffer: Buffer.from(b, "base64"),
    })),
  );
  await expect(m.getByText(/2 images · 1 scene/)).toBeVisible();
  await m.getByLabel("Images per scene").selectOption("1");
  await m.getByLabel("Video timeline").fill("4.5");
  await expect
    .poll(() =>
      m.locator("canvas").evaluate((c: HTMLCanvasElement) => {
        const [red, , blue] = c
          .getContext("2d")!
          .getImageData(100, 100, 1, 1).data;
        return red > 90 && blue > 90;
      }),
    )
    .toBe(true);
});
test("invalid saved editor types recover without a blank screen", async ({
  page,
}) => {
  await page.evaluate(() => {
    const d = JSON.parse(localStorage.getItem("after-hours-v1")!);
    Object.assign(d.settings, {
      background: ["#abcdef"],
      sizing: "unknown",
      direction: "diagonal",
      eco: "false",
      spotify: "false",
      smart: "false",
      displayMode: "bad",
    });
    localStorage.setItem("after-hours-v1", JSON.stringify(d));
  });
  await page.reload();
  await expect(page.locator(".wall > [data-slot]")).toHaveCount(15);
  const { settings } = await stored(page);
  expect(settings.sizing).toBe("auto");
  expect(settings.displayMode).toBe("auto");
  expect(settings.eco).toBe(false);
  expect(settings.spotify).toBe(true);
  expect(settings.smart).toBeFalsy();
  expect(settings.direction).toBeUndefined();
});
test("saved album metadata cannot crash URI generation or select inherited Spotify keys", async ({
  page,
}) => {
  await page.evaluate(() => {
    const d = JSON.parse(localStorage.getItem("after-hours-v1")!);
    d.albums[0].title = String.fromCharCode(0xd800);
    d.albums[1].title = "constructor";
    localStorage.setItem("after-hours-v1", JSON.stringify(d));
  });
  await page.reload();
  await expect(page.locator(".wall > [data-slot]")).toHaveCount(15);
});
test("smart replacement cannot silently remove the source by choosing another visible tile", async ({
  page,
}) => {
  await edit(page);
  await page.getByLabel("Layout", { exact: true }).selectOption("smart");
  await page.locator(".wall [data-slot]").first().click();
  await page.getByRole("dialog").getByText("Replace", { exact: true }).click();
  await page.getByLabel("Search for a replacement").fill("Blonde");
  await expect(
    page.getByTitle("Replace this tile with Blonde", { exact: true }),
  ).toHaveCount(0);
});
test("native Control-click selects instead of opening a dialog", async ({
  page,
}) => {
  await edit(page);
  const tile = page.locator(".wall [data-slot]").first();
  await tile.click({ modifiers: ["Control"] });
  await expect(tile).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
test("video settings persist if the browser reloads during editing", async ({
  page,
}) => {
  await open(page);
  await movie(page).getByLabel("Transition").selectOption("Slide");
  await page.reload();
  await open(page);
  await expect(movie(page).getByLabel("Transition")).toHaveValue("Slide");
});
test("a failed HTML export never leaves the button stuck on Saving", async ({
  page,
}) => {
  await page.evaluate(() => {
    const d = JSON.parse(localStorage.getItem("after-hours-v1")!);
    d.albums.unshift({ id: "photo:lost", title: "Lost", artist: "Photo" });
    localStorage.setItem("after-hours-v1", JSON.stringify(d));
  });
  await page.route("https://coverartarchive.org/**", async (r) => {
    await new Promise((resolve) => setTimeout(resolve, 100));
    await r.abort().catch(() => {});
  });
  await page.reload();
  const button = page.getByTitle(/Download as index.html/);
  await button.click();
  await expect(page.getByText(/A saved photo is missing/)).toBeVisible();
  await page.waitForTimeout(950);
  await expect(button).toBeEnabled({ timeout: 500 });
});
test("closing a pending load cannot replace a later design", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByPlaceholder("Project name").fill("Saved");
  await page.getByTitle("Save this design locally").click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await page.getByLabel("Increase columns").click();
  await page.getByText("Projects", { exact: true }).click();
  await page.evaluate(() => {
    const get = IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.get = function (...args) {
      const request = get.apply(this, args);
      const wrapper = new EventTarget() as any;
      request.onsuccess = () => {
        wrapper.result = request.result;
        setTimeout(() => wrapper.onsuccess?.(), 500);
      };
      return wrapper;
    };
  });
  await page.getByTitle("Load Saved", { exact: true }).click();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(850);
  await expect(page.locator(".wall > [data-slot]")).toHaveCount(18, {
    timeout: 600,
  });
});
test("malformed cached data cannot cause a background script in exported HTML", async ({
  page,
}, info) => {
  const { pathToFileURL } = await import("node:url");
  await page.route("http://127.0.0.1:49372/**", (r) => r.abort());
  await page.evaluate(() => {
    const d = JSON.parse(localStorage.getItem("after-hours-v1")!);
    d.albums[0].title =
      "</script><script>document.body.dataset.injected=1</script>";
    localStorage.setItem("after-hours-v1", JSON.stringify(d));
  });
  await page.reload();
  const wait = page.waitForEvent("download");
  await page.getByText("Export HTML").click();
  const path = info.outputPath("index.html");
  await (await wait).saveAs(path);
  await page.goto(pathToFileURL(path).href);
  await expect(page.locator("body")).not.toHaveAttribute("data-injected", "1");
  await expect(page.locator(".wall > [data-slot]").first()).toHaveAttribute(
    "title",
    /^<\/script>/,
  );
});
const cover = {
  contentType: "image/png",
  headers: { "Access-Control-Allow-Origin": "*" },
  body: Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
    "base64",
  ),
};
test("auto-generation de-duplicates local and online editions across stages", async ({
  page,
}) => {
  await page.route("https://coverartarchive.org/**", (r) => r.fulfill(cover));
  await page.route("**/catalog?**", (r) =>
    r.fulfill({
      json: {
        "release-groups": [
          {
            id: "other-edition",
            title: "Honeymoon",
            "artist-credit": [{ name: "Lana Del Rey" }],
          },
        ],
      },
    }),
  );
  await page.evaluate(() => {
    const d = JSON.parse(localStorage.getItem("after-hours-v1")!);
    d.albums = d.albums.slice(0, 1);
    localStorage.setItem("after-hours-v1", JSON.stringify(d));
  });
  await page.reload();
  await page.getByText("Auto-generate", { exact: true }).click();
  await expect(page.getByText("Generate again")).toBeVisible();
  await expect(
    page.getByLabel("Remove Honeymoon", { exact: true }),
  ).toHaveCount(1);
});
test("volume changes do not refetch or decode all scene artwork", async ({
  page,
}) => {
  let requests = 0;
  await page.route("https://coverartarchive.org/**", (r) => {
    requests++;
    return r.fulfill(cover);
  });
  await page.reload();
  await page.evaluate(() => {
    const decode = window.createImageBitmap.bind(window);
    window.createImageBitmap = ((...args: any[]) => {
      document.body.dataset.decodes = String(
        Number(document.body.dataset.decodes ?? 0) + 1,
      );
      return (decode as any)(...args);
    }) as typeof createImageBitmap;
  });
  await open(page);
  const m = movie(page);
  await expect(m.locator(".clip-hit")).toHaveCount(6);
  await m.locator('input[accept="audio/*"]').setInputFiles({
    name: "test.wav",
    mimeType: "audio/wav",
    buffer: Buffer.from("invalid"),
  });
  await expect(m.getByText(/Unsupported audio/)).toBeVisible();
  const before = await page.locator("body").getAttribute("data-decodes");
  await m.getByLabel("Music volume").press("Home");
  await page.waitForTimeout(350);
  await expect(page.locator("body")).toHaveAttribute("data-decodes", before!, {
    timeout: 450,
  });
  expect(requests).toBeGreaterThan(0);
});
test("volume is undoable and invalidates stale redo history", async ({
  page,
}) => {
  await open(page);
  const m = movie(page);
  await m.getByLabel("Transition").selectOption("Slide");
  await m.getByTitle("Undo video edit").click();
  await m.locator('input[accept="audio/*"]').setInputFiles({
    name: "test.wav",
    mimeType: "audio/wav",
    buffer: Buffer.from("invalid"),
  });
  await m.getByLabel("Music volume").press("Home");
  await expect(m.getByTitle("Redo video edit")).toBeDisabled({ timeout: 500 });
  await m.getByTitle("Undo video edit").click();
  await expect(m.getByLabel("Music volume")).toHaveValue("0.65");
});
test("missing photo references do not trigger requests for the editor document", async ({
  page,
}) => {
  await page.evaluate(() => {
    const d = JSON.parse(localStorage.getItem("after-hours-v1")!);
    d.albums = [{ id: "photo:gone", artist: "Photo", title: "Missing" }];
    localStorage.setItem("after-hours-v1", JSON.stringify(d));
  });
  await page.reload();
  let requests = 0;
  await page.route("http://localhost:4173/", (r) => {
    requests++;
    return r.abort();
  });
  await open(page);
  await expect(movie(page).locator(".clip-hit")).toHaveCount(1);
  expect(requests).toBe(0);
});
test("one damaged IndexedDB entry doesn't hide all other photos", async ({
  page,
}) => {
  const buffer = await page.locator("h1").screenshot();
  await page.locator("input[type=file]").setInputFiles(
    ["first", "second"].map((title) => ({
      name: title + ".png",
      buffer,
      mimeType: "image/png",
    })),
  );
  await page.getByText("Use only these photos").click();
  await expect(page.locator(".list .row")).toHaveCount(2);
  await page.evaluate(async () => {
    const id = JSON.parse(localStorage.getItem("after-hours-v1")!).albums[0].id;
    const req = indexedDB.open("keyval-store");
    await new Promise<void>((resolve, reject) => {
      req.onsuccess = () => {
        const tx = req.result.transaction("keyval", "readwrite");
        tx.objectStore("keyval").put("broken", id);
        tx.oncomplete = () => resolve();
        tx.onerror = reject;
      };
    });
  });
  await page.reload();
  await expect(page.locator('.wall [data-slot="1"] img')).toHaveAttribute(
    "src",
    /^blob:/,
  );
  await expect(page.locator('.wall [data-slot="0"]')).toHaveAttribute(
    "data-unavailable",
    "true",
  );
});
test("a long search within the input limit fits the catalog proxy", async ({
  page,
}) => {
  const q =
    "here is a rather long album name with a lot of extra words to find in the artist and album fields";
  let length = 0;
  await page.route("**/catalog?**", (r) => {
    const query = new URL(r.request().url()).searchParams.get("query")!;
    length = query.length;
    return length > 512
      ? r.fulfill({ status: 400 })
      : r.fulfill({
          json: {
            "release-groups": [
              {
                id: "found",
                title: "Found release",
                "artist-credit": [{ name: "Artist" }],
              },
            ],
          },
        });
  });
  await page.getByPlaceholder("Search artists or albums").fill(q);
  await expect.poll(() => length).toBeGreaterThan(0);
  expect(length).toBeLessThanOrEqual(512);
  await expect(page.getByLabel("Add Found release")).toBeVisible();
});
test("movie tiles follow the zoomed preview instead of stale unzoomed bounds", async ({
  page,
}) => {
  await open(page);
  const m = movie(page);
  await m.getByText("Canvas, layout & motion").click();
  await m.getByLabel("Scene motion").selectOption("zoom");
  await m.getByLabel("Video timeline").fill("3.8");
  await expect
    .poll(() =>
      m
        .locator(".clip-hit")
        .first()
        .evaluate(
          (el) =>
            el.getBoundingClientRect().left -
            el.parentElement!.getBoundingClientRect().left,
        ),
    )
    .toBeLessThan(-4);
});
test("save waits for project names before offering an overwrite", async ({
  page,
}) => {
  await page.evaluate(() => {
    const get = IDBObjectStore.prototype.getAllKeys;
    IDBObjectStore.prototype.getAllKeys = function (...args) {
      const req = get.apply(this, args);
      const wrapper = new EventTarget() as any;
      req.onsuccess = () => {
        wrapper.result = ["My design"];
        setTimeout(() => wrapper.onsuccess?.(), 700);
      };
      return wrapper;
    };
  });
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByPlaceholder("Project name").fill("My design");
  const submit = page.getByTitle("Save this design locally");
  expect(await submit.isDisabled()).toBe(true);
  await expect(submit).toHaveText("Overwrite saved project");
  await expect(submit).toBeEnabled();
});
test("crop editor falls back to the visible thumbnail and reports missing artwork", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.route("**/front-250", (r) =>
    r.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="250" height="250"/>',
    }),
  );
  await edit(page);
  await page.locator("[data-slot]").first().press("Enter");
  await expect(page.locator(".crop img")).toHaveJSProperty(
    "naturalWidth",
    250,
    { timeout: 2500 },
  );
  await page.keyboard.press("Escape");
  await page.route("**/front-250", (r) => r.abort());
  // Start a new document so the grid cannot reuse the successful thumbnail.
  await page.reload();
  await edit(page);
  await page.locator("[data-slot]").nth(1).press("Enter");
  await expect(page.locator(".crop")).toContainText("Preview unavailable");
});

test("EVOLution and pasted Spotify links export direct albums instead of searches", async ({
  page,
}, info) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("**/spotify-installed", (r) => r.fulfill({ json: true }));
  await page.route("http://127.0.0.1:49372/sign", (r) =>
    r.fulfill({
      json: JSON.parse(r.request().postData()!).map(
        (uri: string) => "signed:" + uri,
      ),
    }),
  );
  await page.evaluate(() => {
    const key = "after-hours-v1",
      d = JSON.parse(localStorage.getItem(key)!);
    Object.assign(d.albums[0], {
      artist: "Sabrina Carpenter",
      title: "EVOLution",
    });
    d.albums[1].title = "Unmapped edition";
    localStorage.setItem(key, JSON.stringify(d));
  });
  await page.reload();
  await edit(page);
  const tiles = page.locator(".wall [data-slot]");
  await tiles.nth(1).click();
  const input = page.getByLabel("Spotify album link", { exact: true });
  await input.fill("https://open.spotify.com/track/55huyEjfSVsk9nnmmKp5df", {
    timeout: 2000,
  });
  const apply = page.getByRole("button", { name: "Apply", exact: true });
  await expect(apply).toBeDisabled();
  await input.fill(
    "https://open.spotify.com/intl-de/album/55huyEjfSVsk9nnmmKp5df?si=abc",
  );
  await apply.click();
  await page.reload();
  const download = page.waitForEvent("download");
  await page.getByText("Export HTML").click();
  const file = info.outputPath("index.html");
  await (await download).saveAs(file);
  await page.goto((await import("node:url")).pathToFileURL(file).href);
  await page.evaluate(() => {
    document.documentElement.classList.add("plash-is-browsing-mode");
    window.open = (url) => {
      document.body.dataset.web = String(url);
      return null;
    };
    window.fetch = async (url, init) => {
      const { uri, signature } = JSON.parse(String(init?.body));
      if (
        String(url) === "http://127.0.0.1:49372/open" &&
        signature === "signed:" + uri
      )
        document.body.dataset.uri = uri;
      return new Response(null, { status: 502 });
    };
  });
  for (const [i, id] of [
    "7iOAJaGBmk67o337zaqt0R",
    "55huyEjfSVsk9nnmmKp5df",
  ].entries()) {
    await tiles.nth(i).dblclick();
    await expect(page.locator("body")).toHaveAttribute(
      "data-uri",
      "spotify:album:" + id,
    );
    await expect(page.locator("body")).toHaveAttribute(
      "data-web",
      "https://open.spotify.com/album/" + id,
    );
    await expect(page.locator("#spotify-fallback")).toHaveAttribute(
      "href",
      "https://open.spotify.com/album/" + id,
    );
  }
});

for (const installed of [true, false])
  test(
    "Plash uses direct album links with Spotify installed: " + installed,
    async ({ page }, info) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.route("**/spotify-installed", (r) =>
        r.fulfill({ json: installed }),
      );
      await page.route("http://127.0.0.1:49372/sign", (r) =>
        r.fulfill({
          json: JSON.parse(r.request().postData()!).map(
            (uri: string) => "signed:" + uri,
          ),
        }),
      );
      await page.route("**/catalog?group=*", (r) =>
        r.fulfill({
          json: {
            spotifyId: r.request().url().endsWith("0001")
              ? "55huyEjfSVsk9nnmmKp5df"
              : null,
          },
        }),
      );
      await page.evaluate(() => {
        const key = "after-hours-v1",
          d = JSON.parse(localStorage.getItem(key)!);
        d.albums = [
          { id: "goblin", artist: "Tyler, The Creator", title: "Goblin" },
          {
            id: "00000000-0000-0000-0000-000000000001",
            artist: "Example",
            title: "Album",
          },
          {
            id: "00000000-0000-0000-0000-000000000002",
            artist: "Example",
            title: "Missing",
          },
        ];
        localStorage.setItem(key, JSON.stringify(d));
      });
      await page.reload();
      const pending = page.waitForEvent("download");
      await page.getByText("Export HTML").click();
      const file = info.outputPath("index.html");
      await (await pending).saveAs(file);
      await expect(page.getByText("Missing Spotify links (1)")).toBeVisible();
      await page.goto((await import("node:url")).pathToFileURL(file).href);
      await page.evaluate(() => {
        document.documentElement.classList.add("plash-is-browsing-mode");
        window.open = (url) => {
          document.body.dataset.request = String(url);
          return null;
        };
        window.fetch = async (url, init) => {
          const { uri, signature } = JSON.parse(String(init?.body));
          if (
            String(url) === "http://127.0.0.1:49372/open" &&
            signature === "signed:" + uri
          )
            document.body.dataset.request = uri;
          return new Response(null, { status: 204 });
        };
      });
      const tiles = page.locator(".wall [data-slot]");
      for (const [i, id] of [
        "5nozPsVrPay3O2qGOd1pZg",
        "55huyEjfSVsk9nnmmKp5df",
      ].entries()) {
        await tiles.nth(i).dblclick();
        await expect(page.locator("body")).toHaveAttribute(
          "data-request",
          (installed ? "spotify:album:" : "https://open.spotify.com/album/") +
            id,
        );
      }
      await expect(tiles.nth(2)).toHaveAttribute("data-linked", "false");
      expect(await page.content()).not.toContain("spotify:search:");
    },
  );

test("HTML export bounds slow Spotify lookups and shows a spinner until download", async ({
  page,
}) => {
  await page.route("**/catalog?group=*", async (r) => {
    await new Promise((resolve) => setTimeout(resolve, 12000));
    await r.abort().catch(() => {});
  });
  await page.evaluate(() => {
    const key = "after-hours-v1",
      d = JSON.parse(localStorage.getItem(key)!);
    d.albums = Array.from({ length: 20 }, (_, i) => ({
      id: "00000000-0000-0000-0000-" + String(i).padStart(12, "0"),
      title: "Unknown " + i,
      artist: "Example",
    }));
    localStorage.setItem(key, JSON.stringify(d));
  });
  await page.reload();
  const download = page.waitForEvent("download", { timeout: 9000 });
  await page.getByText("Export HTML").click();
  await expect(page.locator(".download-actions .spinner")).toBeVisible();
  await download;
  await expect(page.locator(".download-actions .spinner")).toHaveCount(0);
  await expect(page.getByText("Missing Spotify links (20)")).toBeVisible();
});
