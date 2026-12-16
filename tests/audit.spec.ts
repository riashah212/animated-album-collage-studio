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
