import { test, expect } from "@playwright/test";
import { pathToFileURL } from "node:url";
test("edit the collection, persist settings and run an offline export", async ({
  page,
  context,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("https://coverartarchive.org/**", (route) =>
    route.fulfill({
      contentType: "image/png",
      headers: { "Access-Control-Allow-Origin": "*" },
      body: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
        "base64",
      ),
    }),
  );
  await page.route("**/catalog?**", (r) =>
    r.fulfill({ json: { "release-groups": [] } }),
  );
  await page.goto("/");
  await expect(page.locator(".wall img")).toHaveCount(15);
  await page.getByLabel("Remove Blonde").click();
  await page.getByPlaceholder("Search artists or albums").fill("Blonde");
  await page.getByLabel("Add Blonde").click();
  await page.getByLabel("Clear search").click();
  await page.getByText("For you").click();
  await expect(page.getByLabel("Add channel ORANGE")).toBeVisible();
  await page.getByLabel("Increase columns").click();
  await page.getByRole("switch", { name: "Battery saver" }).click();
  await page.reload();
  await expect(
    page.getByRole("switch", { name: "Battery saver" }),
  ).toHaveAttribute("aria-checked", "true");
  await expect(page.locator(".wall img")).toHaveCount(18);
  await page.setViewportSize({ width: 375, height: 812 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    375,
  );
  await page.getByLabel("Decrease columns").click();
  await page.getByRole("switch", { name: "Battery saver" }).click();
  await page.getByLabel("Animation interval").press("Home");
  const waiting = page.waitForEvent("download");
  await page.getByText("Export HTML").click();
  const file = info.outputPath("wall.html");
  const download = await waiting;
  expect(download.suggestedFilename()).toBe("index.html");
  await download.saveAs(file);
  await context.setOffline(true);
  await page.goto(pathToFileURL(file).href);
  expect(errors).toEqual([]);
  await expect(page.locator('.wall img[src^="data:"]')).toHaveCount(15);
  const first = await page
    .locator(".wall div")
    .evaluateAll((nodes) => nodes.map((n) => n.title));
  await expect
    .poll(
      () =>
        page
          .locator(".wall div")
          .evaluateAll((nodes) => nodes.map((n) => n.title)),
      { timeout: 6000 },
    )
    .not.toEqual(first);
  expect(errors).toEqual([]);
});

test("reduced motion and portable Spotify links work without a companion", async ({
  page,
}, info) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("https://coverartarchive.org/**", (route) => route.abort());
  await page.route("http://127.0.0.1:49372/**", (route) => route.abort());
  await page.goto("/");
  await page.getByLabel("Animation interval").press("Home");
  const waiting = page.waitForEvent("download");
  await page.getByText("Export HTML").click();
  const file = info.outputPath("portable.html");
  await (await waiting).saveAs(file);
  await page.goto(pathToFileURL(file).href);
  await page.evaluate(() => {
    window.open = (url) => {
      document.body.dataset.link = String(url);
      return null;
    };
  });
  const tile = page.locator(".wall div").first();
  await tile.dblclick();
  await expect(page.locator("body")).toHaveAttribute(
    "data-link",
    /^https:\/\/open\.spotify\.com\/album\/[a-zA-Z0-9]{22}$/,
  );
  await page.waitForTimeout(3500);
  await expect(page.locator('.wall div[title^="Born to Die"]')).toHaveCount(1);
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
});

for (const effect of [
  "Drifting rows",
  "Drifting columns",
  "Flipping covers",
  "Flip by row",
  "Flip by column",
  "Flip all together",
  "Flip wave",
  "Gentle float",
  "Soft crossfade",
]) {
  test(
    effect + " transitions in an exported wallpaper",
    async ({ page }, info) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.route("https://coverartarchive.org/**", (r) => r.abort());
      await page.route("http://127.0.0.1:49372/**", (r) => r.abort());
      await page.goto("/");
      await page.getByLabel("Animation effect").selectOption(effect);
      await page.getByLabel("Animation interval").press("Home");
      expect(
        await page
          .locator("button:not([title]):not([aria-describedby])")
          .count(),
      ).toBe(0);
      const waiting = page.waitForEvent("download");
      await page.getByText("Export HTML").click();
      const path = info.outputPath("effect.html");
      await (await waiting).saveAs(path);
      await page.goto(pathToFileURL(path).href);
      const covers = () =>
        page
          .locator(".wall > [data-slot]")
          .evaluateAll((nodes) => nodes.map((n) => n.title));
      const start = await covers();
      const batch =
        effect === "Flipping covers"
          ? 1
          : effect === "Flip by row"
            ? 5
            : effect === "Flip by column"
              ? 3
              : 15;
      if (batch < 15) {
        const moving = () =>
          page
            .locator(".wall > [data-slot]")
            .evaluateAll((nodes) =>
              nodes.flatMap((node, i) =>
                node.getAnimations().length ? [i] : [],
              ),
            );
        await expect.poll(async () => (await moving()).length).toBe(batch);
        const first = await moving();
        if (batch === 5) expect(first).toEqual([0, 1, 2, 3, 4]);
        if (batch === 3) expect(first).toEqual([0, 5, 10]);
        await expect
          .poll(
            async () =>
              (await covers()).filter((v, i) => v !== start[i]).length,
          )
          .toBe(batch);
        await expect
          .poll(async () => {
            const active = await moving();
            return active.length === batch && active[0] !== first[0];
          })
          .toBeTruthy();
        const second = await moving();
        if (batch === 5) expect(second).toEqual([5, 6, 7, 8, 9]);
        if (batch === 3) expect(second).toEqual([1, 6, 11]);
        if (batch === 1) {
          expect(second[0] % 5).not.toBe(first[0] % 5);
          expect(Math.floor(second[0] / 5)).not.toBe(Math.floor(first[0] / 5));
        }
        expect(errors).toEqual([]);
        return;
      }
      await expect
        .poll(
          async () => {
            const current = await covers();
            return (
              current.length === 15 && current.every((v, i) => v !== start[i])
            );
          },
          { timeout: 8000 },
        )
        .toBeTruthy();
      expect(errors).toEqual([]);
    },
  );
}
test("one search finds mixed terms and remembers remote matches offline", async ({
  page,
}) => {
  await page.route("https://coverartarchive.org/**", (r) => r.abort());
  await page.route("**/catalog?**", (r) =>
    r.fulfill({
      json: {
        "release-groups": [
          {
            id: "example",
            title: "Kid A",
            "artist-credit": [{ name: "Radiohead" }],
          },
        ],
      },
    }),
  );
  await page.goto("/");
  const input = page.getByPlaceholder("Search artists or albums");
  await input.fill("Frank Blonde");
  await expect(page.getByLabel("Remove Blonde")).toBeVisible();
  await input.fill("radiohead");
  await expect(page.getByLabel("Add Kid A")).toBeVisible();
  await page.reload();
  await page.route("**/catalog?**", (r) => r.abort());
  await input.fill("kid radio");
  await expect(page.getByLabel("Add Kid A")).toBeVisible();
});
test("tooltips, column moves, cover swaps and search drops persist", async ({
  page,
}, info) => {
  await page.route("https://coverartarchive.org/**", (r) => r.abort());
  await page.route("**/catalog?**", (r) =>
    r.fulfill({ json: { "release-groups": [] } }),
  );
  await page.route("http://127.0.0.1:49372/**", (r) => r.abort());
  await page.goto("/");
  for (const name of ["Shuffle", "Pause", "Fullscreen"]) {
    const button = page.getByRole("button", { name, exact: true });
    await button.hover();
    await expect(button.getByRole("tooltip")).toBeVisible();
  }
  await page.getByLabel("Pause", { exact: true }).click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const tiles = page.locator(".wall > [data-slot]");
  const titles = () => tiles.evaluateAll((nodes) => nodes.map((n) => n.title));
  const initial = await titles();
  await page
    .locator('[data-column="0"]')
    .dragTo(page.locator('[data-column="2"]'));
  const moved = await titles();
  for (const i of [0, 5, 10]) expect(moved[i + 2]).toBe(initial[i]);
  await tiles.nth(1).dragTo(tiles.nth(4));
  expect((await titles())[4]).toBe(moved[1]);
  await page
    .getByPlaceholder("Search artists or albums")
    .fill("channel orange");
  await page.locator(".row").first().dragTo(tiles.nth(6));
  expect((await titles())[6]).toContain("channel ORANGE");
  const arranged = await titles();
  await page.reload();
  await expect(tiles).toHaveCount(15);
  expect(await titles()).toEqual(arranged);
  const wait = page.waitForEvent("download");
  await page.getByText("Export HTML").click();
  const file = info.outputPath("arranged.html");
  await (await wait).saveAs(file);
  await page.goto(pathToFileURL(file).href);
  expect(await titles()).toEqual(arranged);
});
test("preview loops, freezes mid-cycle and keeps pause independent of editing", async ({
  page,
}) => {
  await page.route("https://coverartarchive.org/**", (r) => r.abort());
  await page.goto("/");
  await page.getByLabel("Animation effect").selectOption("Drifting rows");
  await page.getByLabel("Animation interval").press("Home");
  const tile = page.locator('[data-slot="0"]');
  const position = () => tile.evaluate((el) => getComputedStyle(el).transform);
  await expect.poll(position).not.toBe("none");
  const first = await tile.getAttribute("title");
  await expect.poll(() => tile.getAttribute("title")).not.toBe(first);
  const second = await tile.getAttribute("title");
  await expect.poll(() => tile.getAttribute("title")).not.toBe(second);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Pause").click();
  await expect
    .poll(() => tile.evaluate((el) => el.getAnimations()[0]?.playState))
    .toBe("paused");
  const frozen = await position();
  await page.waitForTimeout(350);
  expect(await position()).toBe(frozen);
  await button("Play").click();
  await expect.poll(position).not.toBe(frozen);
  await button("Edit").click();
  await expect(page.locator(".grips")).toBeVisible();
  expect(await position()).toBe("none");
  await button("Preview").click();
  await expect.poll(position).not.toBe("none");
  await button("Pause").click();
  await button("Edit").click();
  await button("Preview").click();
  await expect(button("Play")).toBeVisible();
  expect(await position()).toBe("none");
});

test("photos persist locally, optional links are independent, and exports fill the screen", async ({
  page,
  context,
}, info) => {
  await page.route("https://coverartarchive.org/**", (r) => r.abort());
  await page.goto("/");
  const spotify = page.getByRole("switch", { name: "Open albums in Spotify" });
  await expect(spotify).toHaveAttribute("aria-checked", "true");
  await spotify.click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const file = {
    name: "garden.png",
    mimeType: "image/png",
    buffer: await page.locator("h1").screenshot(),
  };
  const input = page.locator("input[type=file]");
  await input.setInputFiles(file);
  await page.getByText("Add to current wallpaper").click();
  await expect(page.getByLabel("Edit link for garden")).toBeVisible();
  await expect(page.locator('[data-slot="0"]')).toHaveAttribute(
    "data-linked",
    "false",
  );
  await expect(page.locator('[data-slot="1"]')).toHaveAttribute(
    "data-linked",
    "false",
  );
  await page.getByLabel("Edit link for garden").click();
  await page.getByLabel("Photo URL").fill("https://example.org/garden");
  await page.getByText("Save link").click();
  await page.reload();
  await expect(spotify).toHaveAttribute("aria-checked", "false");
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(page.locator('[data-slot="0"] img')).toHaveAttribute(
    "src",
    /^blob:/,
  );
  await expect(page.locator('[data-slot="0"]')).toHaveAttribute(
    "data-linked",
    "true",
  );
  await page.getByLabel("Increase rows").click();
  const stage = await page.locator(".stage").boundingBox();
  expect(await page.locator(".wall").boundingBox()).toEqual(stage);
  const waiting = page.waitForEvent("download");
  await page.getByText("Export HTML").click();
  const path = info.outputPath("mixed.html");
  await (await waiting).saveAs(path);
  await context.setOffline(true);
  await page.goto(pathToFileURL(path).href);
  await expect(page.locator('[data-slot="0"] img')).toHaveAttribute(
    "src",
    /^data:image/,
  );
  expect(await page.locator(".wall").boundingBox()).toEqual({
    x: 0,
    y: 0,
    ...page.viewportSize(),
  });
  await page.evaluate(() => {
    window.open = (url) => {
      document.body.dataset.link = String(url);
      return null;
    };
  });
  await page.locator('[data-slot="1"]').dispatchEvent("dblclick");
  await expect(page.locator("body")).not.toHaveAttribute("data-link", /.+/);
  await page.locator('[data-slot="0"]').dispatchEvent("dblclick");
  await expect(page.locator("body")).toHaveAttribute(
    "data-link",
    "https://example.org/garden",
  );
});

test("photo-only library and For you remain usable without MusicBrainz", async ({
  page,
}) => {
  await page.route("https://coverartarchive.org/**", (r) => r.abort());
  await page.route("**/catalog?**", (r) => r.abort());
  await page.goto("/");
  await page.getByPlaceholder("Search artists or albums").fill("Frank");
  await page.getByText("For you").click();
  await expect(page.getByLabel("Add channel ORANGE")).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await page.getByRole("button", { name: /^Selected/ }).click();
  const buffer = await page.locator("h1").screenshot();
  await page.locator("input[type=file]").setInputFiles(
    ["sky", "sea"].map((name) => ({
      name: name + ".png",
      mimeType: "image/png",
      buffer,
    })),
  );
  await page.getByText("Use only these photos").click();
  await expect(page.locator(".row")).toHaveCount(2);
  await page.reload();
  await expect(page.locator(".row")).toHaveCount(2);
  await page.getByText("For you").click();
  await expect(page.getByText("Starter picks")).toBeVisible();
  await expect(page.getByLabel("Add Blonde")).toBeVisible();
});
test("Auto fills covers, Fit preserves them and Match screen explains its adjustment", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.addInitScript(() => {
    if (location.protocol === "http:")
      localStorage.setItem(
        "after-hours-v1",
        JSON.stringify({
          albums: [{ id: "test", artist: "Artist", title: "Cover" }],
          settings: { rows: 7, cols: 7 },
        }),
      );
  });
  await page.route("https://coverartarchive.org/**", (route) =>
    route.fulfill({
      contentType: "image/png",
      headers: { "Access-Control-Allow-Origin": "*" },
      body: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
        "base64",
      ),
    }),
  );
  await page.route("http://127.0.0.1:49372/**", (r) => r.abort());
  await page.goto("/");
  const images = page.locator(".wall img");
  await expect(images).toHaveCount(49);
  await expect(images.first()).toHaveCSS("object-fit", "cover");
  await expect(
    page.getByRole("group", { name: "Image fit" }).getByRole("button"),
  ).toHaveText(["Auto", "Fill", "Fit"]);
  await page.getByRole("button", { name: "Fill", exact: true }).click();
  await expect(images.first()).toHaveCSS("object-fit", "cover");
  await page.getByRole("button", { name: "Fit", exact: true }).click();
  const match = page.getByRole("button", { name: /Match screen/ });
  await match.hover();
  await expect(page.locator("#match-tip")).toBeVisible();
  await expect(page.locator("#match-tip")).toContainText("Detected screen:");
  await match.click();
  const ratio = await page.evaluate(() => screen.width / screen.height);
  await expect(images).toHaveCount(7 * Math.round(7 / ratio));
  const waiting = page.waitForEvent("download");
  await page.getByText("Export HTML").click();
  const file = info.outputPath("fit.html");
  await (await waiting).saveAs(file);
  await page.goto(pathToFileURL(file).href);
  await expect(images.first()).toHaveCSS("object-fit", "contain");
  expect(await page.locator(".wall").boundingBox()).toEqual({
    x: 0,
    y: 0,
    ...page.viewportSize(),
  });
});

test("replacing a grid with one photo shows it just once on reload and export", async ({
  page,
}, info) => {
  await page.route("https://coverartarchive.org/**", (r) => r.abort());
  await page.goto("/");
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.locator("input[type=file]").setInputFiles({
    name: "portrait.png",
    mimeType: "image/png",
    buffer: await page.locator("h1").screenshot(),
  });
  await page.getByText("Use only this photo", { exact: true }).click();
  const tiles = page.locator(".wall > [data-slot]");
  await expect(tiles).toHaveCount(1);
  await page.reload();
  await expect(tiles).toHaveCount(1);
  await expect(tiles.locator("img")).toHaveCSS("object-fit", "cover");
  await page.getByText("Tile photo", { exact: true }).click();
  await expect(tiles).toHaveCount(15);
  await page.getByText("Show once", { exact: true }).click();
  const wait = page.waitForEvent("download");
  await page.getByText("Export HTML").click();
  const file = info.outputPath("solo.html");
  await (await wait).saveAs(file);
  await page.goto(pathToFileURL(file).href);
  await expect(tiles).toHaveCount(1);
  await expect(tiles.locator("img")).toHaveCSS("object-fit", "cover");
});
test("auto follows the display, not window width, and custom settings persist", async ({
  page,
}, info) => {
  await page.addInitScript(() => {
    Object.defineProperty(screen, "width", { configurable: true, value: 1920 });
    Object.defineProperty(screen, "height", {
      configurable: true,
      value: 1080,
    });
  });
  await page.route("https://coverartarchive.org/**", (r) => r.abort());
  await page.route("http://127.0.0.1:49372/**", (r) => r.abort());
  await page.goto("/");
  const cells = page.locator(".wall > [data-slot]");
  await expect(cells).toHaveCount(28);
  await page.setViewportSize({ width: 840, height: 700 });
  await expect(cells).toHaveCount(28);
  await page.evaluate(() => {
    Object.defineProperty(screen, "width", { value: 1080 });
    Object.defineProperty(screen, "height", { value: 1920 });
    window.dispatchEvent(new Event("resize"));
  });
  await expect(page.getByText(/Detected.*4 × 7 grid/)).toBeVisible();
  const stage = await page.locator(".stage").boundingBox();
  expect(stage!.width / stage!.height).toBeCloseTo(9 / 16, 2);
  await page.getByLabel("Custom display").click();
  await page.getByLabel("Width", { exact: true }).fill("1200");
  await page.getByLabel("Height", { exact: true }).fill("1200");
  await page.getByText("Apply size").click();
  await expect(cells).toHaveCount(16);
  await page.getByLabel("Increase columns").click();
  await page.reload();
  await expect(cells).toHaveCount(20);
  await expect(page.getByLabel("Width", { exact: true })).toHaveValue("1200");
  const wait = page.waitForEvent("download");
  await page.getByText("Export HTML").click();
  const file = info.outputPath("custom.html");
  await (await wait).saveAs(file);
  await page.getByLabel("Auto display").click();
  await expect(cells).toHaveCount(28);
  await page.goto(pathToFileURL(file).href);
  await expect(cells).toHaveCount(20);
});
test("an automatic export adapts when opened on a different screen", async ({
  page,
}, info) => {
  await page.route("https://coverartarchive.org/**", (r) => r.abort());
  await page.route("http://127.0.0.1:49372/**", (r) => r.abort());
  await page.goto("/");
  await expect(page.locator(".wall > [data-slot]")).toHaveCount(15);
  const wait = page.waitForEvent("download");
  await page.getByText("Export HTML").click();
  const file = info.outputPath("auto.html");
  await (await wait).saveAs(file);
  await page.addInitScript(() => {
    Object.defineProperty(screen, "width", { value: 1920 });
    Object.defineProperty(screen, "height", { value: 1080 });
  });
  await page.goto(pathToFileURL(file).href);
  await expect(page.locator(".wall > [data-slot]")).toHaveCount(28);
});

const coverFixture = {
  contentType: "image/png",
  headers: { "Access-Control-Allow-Origin": "*" },
  body: Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
    "base64",
  ),
};
test("Auto-generate adds personalized picks, rerolls without accumulating, and restores the original layout", async ({
  page,
}) => {
  await page.route("https://coverartarchive.org/**", (r) =>
    r.fulfill(coverFixture),
  );
  await page.route("**/catalog?**", (r) => r.abort());
  await page.goto("/");
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const tiles = page.locator(".wall > [data-slot]");
  await tiles.nth(1).dragTo(tiles.nth(4));
  const layout = () => tiles.evaluateAll((nodes) => nodes.map((n) => n.title));
  const original = await layout();
  await page.getByText("Auto-generate", { exact: true }).click();
  await expect(page.getByText("5 recommended albums added.")).toBeVisible();
  await expect(page.locator(".row")).toHaveCount(23);
  const first = await layout();
  expect(first).toContain("channel ORANGE — Frank Ocean");
  expect(first).toContain("Honeymoon — Lana Del Rey");
  await page.getByText("Generate again", { exact: true }).click();
  await expect.poll(layout).not.toEqual(first);
  await expect(page.locator(".row")).toHaveCount(23);
  await page.getByText("Undo", { exact: true }).click();
  expect(await layout()).toEqual(original);
  await expect(page.locator(".row")).toHaveCount(18);
});
test("generated mixes stay unique on oversized grids and permit explicit Shift copies", async ({
  page,
}, info) => {
  await page.route("https://coverartarchive.org/**", (r) =>
    r.fulfill(coverFixture),
  );
  await page.route("**/catalog?**", (r) => r.abort());
  await page.route("http://127.0.0.1:49372/**", (r) => r.abort());
  await page.goto("/");
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  for (let i = 0; i < 3; i++) await page.getByLabel("Increase columns").click();
  for (let i = 0; i < 2; i++) await page.getByLabel("Increase rows").click();
  await page.getByText("Auto-generate", { exact: true }).click();
  await expect(page.getByText(/to avoid repeats/)).toBeVisible();
  const squares = page.locator(".wall > [data-slot]");
  await expect(squares).toHaveCount(40);
  await expect(page.locator(".grips [data-column]")).toHaveCount(8);
  const tiles = page.locator('.wall > [data-slot]:not([data-album="-1"])');
  const titles = () =>
    tiles.evaluateAll((nodes) => nodes.map((n) => n.getAttribute("title")));
  const original = await titles();
  expect(original.length).toBeGreaterThan(1);
  expect(new Set(original).size).toBe(original.length);
  const wait = page.waitForEvent("download");
  await page.getByText("Export HTML").click();
  const file = info.outputPath("distinct.html");
  await (await wait).saveAs(file);
  await page.keyboard.down("Shift");
  await tiles.first().dragTo(tiles.nth(1));
  await page.keyboard.up("Shift");
  expect((await titles())[1]).toBe(original[0]);
  const beforeAdd = await tiles.count();
  await page.locator('.wall > [data-album="-1"]').first().click();
  await expect(page.getByText("Add to this square")).toBeVisible();
  await page.locator(".replace-results button").first().click();
  await expect(tiles).toHaveCount(beforeAdd + 1);
  await page.getByText("Fill with repeats").click();
  await expect(tiles).toHaveCount(40);
  await page.goto(pathToFileURL(file).href);
  await expect(squares).toHaveCount(40);
  expect(await titles()).toEqual(original);
  for (let i = 0; i < 5; i++) {
    await page.evaluate(() => {
      for (const animation of document.getAnimations()) animation.finish();
    });
    await page.waitForTimeout(70);
    const current = await titles();
    expect(new Set(current).size).toBe(current.length);
  }
});
