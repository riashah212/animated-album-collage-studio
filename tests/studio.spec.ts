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

