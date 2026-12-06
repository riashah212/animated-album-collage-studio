import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
test.beforeEach(async ({ page }) => {
  await page.route("https://coverartarchive.org/**", (r) => r.abort());
  await page.goto("/");
  await page.getByRole("button", { name: "Edit", exact: true }).click();
});
test("projects, history, group selection", async ({ page }) => {
  const b = (name: string) => page.getByRole("button", { name, exact: true });
  const tiles = page.locator(".arrange [data-slot]");
  await b("Select multiple").click();
  await tiles.nth(0).click();
  await tiles.nth(1).click();
  await b("Rotate ↻").click();
  await b("Mirror").click();
  const before = await tiles.evaluateAll((nodes) => nodes.map((n) => n.title));
  await tiles.first().dragTo(tiles.nth(4));
  expect(await tiles.nth(4).getAttribute("title")).toBe(before[0]);
  expect(await tiles.nth(5).getAttribute("title")).toBe(before[1]);
  await page.keyboard.press("Control+z");
  expect(await tiles.nth(0).getAttribute("title")).toBe(before[0]);
  await b("Redo").click();
  expect(await tiles.nth(4).getAttribute("title")).toBe(before[0]);
  await tiles.nth(4).click();
  await tiles.nth(5).click();
  await expect(b("Lock / unlock")).toHaveCount(0);

  await page.keyboard.press("Control+s");
  await page.getByLabel("Project name").fill("Vacation");
  await b("Save project").click();
  await b("Clear all").click();
  await b("Start fresh").click();
  await expect(tiles).toHaveCount(0);
  await b("Projects").click();
  await b("Vacation").click();
  await expect(tiles).toHaveCount(15);

  await tiles.first().focus();
  await page.keyboard.press("Delete");
  await expect(page.locator(".row")).toHaveCount(17);
  await b("Undo").click();
  await expect(page.locator(".row")).toHaveCount(18);
});
test("drop a file, set direction, smart layout and export HTML", async ({
  page,
}, info) => {
  const tiles = page.locator(".arrange [data-slot]");
  const transfer = await page.evaluateHandle(async () => {
    const c = document.createElement("canvas");
    c.width = c.height = 30;
    const blob = await new Promise<Blob>((resolve) =>
      c.toBlob((b) => resolve(b!)),
    );
    const dt = new DataTransfer();
    dt.items.add(new File([blob], "drop.png", { type: "image/png" }));
    return dt;
  });
  await tiles.nth(2).dispatchEvent("drop", { dataTransfer: transfer });
  await expect(tiles.nth(2)).toHaveAttribute("title", /drop/);
  await tiles.nth(2).click();
  await expect(page.getByText("Lock tile", { exact: true })).toHaveCount(0);
  await page
    .getByText("Cancel", { exact: true })
    .filter({ visible: true })
    .click();
  await page.getByLabel("Increase rows").click();
  await page.getByLabel("Increase rows").click();

  await page.getByLabel("Layout", { exact: true }).selectOption("smart");
  await page.getByLabel("Animation direction").selectOption("Right");
  await expect(page.getByLabel("Text overlay")).toHaveCount(0);
  await page.getByLabel("Animation effect").selectOption("Drifting rows");
  await expect(tiles).toHaveCount(19);
  await expect(page.locator(".caption")).toHaveCount(0);
  await page.route("http://127.0.0.1:49372/**", (r) => r.abort());
  const wait = page.waitForEvent("download");
  await page.getByText("Export HTML").click();
  const path = info.outputPath("index.html");
  await (await wait).saveAs(path);
  await page.goto(pathToFileURL(path).href);
  await expect(page.locator(".caption")).toHaveCount(0);
  await expect(page.locator("[data-slot]")).toHaveCount(19);
  await expect(page.locator("[data-locked]")).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => document.getAnimations().length))
    .toBeGreaterThan(0);
});
test("saved photo and transform survive clear, reload and project load", async ({
  page,
}) => {
  const b = (name: string) => page.getByRole("button", { name, exact: true });
  await page.locator("input[type=file]").setInputFiles({
    name: "holiday.png",
    mimeType: "image/png",
    buffer: await page.locator("h1").screenshot(),
  });
  await page.getByText("Use only this photo", { exact: true }).click();
  const image = page.locator(".arrange .wall img");
  await image.click({ button: "right" });
  await b("Rotate ↻").click();
  await b("Mirror").click();
  await b("Apply").click();
  await b("Save").click();
  await page.getByLabel("Project name").fill("Family");
  await b("Save project").click();
  await b("Clear all").click();
  await b("Start fresh").click();
  await page.reload();
  await b("Projects").click();
  await b("Family").click();
  await expect(image).toHaveCSS("rotate", "90deg");
  await expect(image).toHaveCSS("scale", "-1 1");
  await expect
    .poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth))
    .toBeGreaterThan(0);
});
test("modifier selection is visible and Escape clears it", async ({ page }) => {
  const tiles = page.locator(".arrange [data-slot]");
  const selected = page.locator('.arrange [aria-pressed="true"]');
  for (const [i, key] of (["Shift", "Meta", "Control"] as const).entries()) {
    // macOS turns native Ctrl-click into a context menu; exercise the ordinary
    // ctrlKey click dispatched by Windows/Linux without overriding that gesture.
    const toggle = () =>
      key === "Control" && process.platform === "darwin"
        ? tiles.nth(i).dispatchEvent("click", { ctrlKey: true, button: 0 })
        : tiles.nth(i).click({ modifiers: [key] });
    await toggle();
    await expect(selected).toHaveCount(1);
    expect(
      await tiles
        .nth(i)
        .evaluate((el) => getComputedStyle(el, "::after").content),
    ).toContain("✓");
    await toggle();
    await expect(selected).toHaveCount(0);
    await page.keyboard.press("Escape");
  }
  await tiles.first().click({ modifiers: ["Shift"] });
  await tiles.nth(1).click({ modifiers: ["Meta"] });
  await expect(selected).toHaveCount(2);
  await page.keyboard.press("Escape");
  await expect(selected).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Compare" })).toHaveCount(0);
});
test("preset shapes, orientation, fullscreen and automatic screen detection", async ({
  page,
}) => {
  const preset = page.getByLabel("Aspect ratio preset");
  const shape = async (r: number) =>
    expect
      .poll(async () => {
        const b = (await page.locator(".stage").boundingBox())!;
        return b.width / b.height;
      })
      .toBeCloseTo(r, 2);
  await expect(preset).toHaveValue("auto");
  for (const [label, ratio] of [
    ["Desktop · 16:9", 16 / 9],
    ["Tablet · 4:3", 4 / 3],
    ["Ultrawide · 21:9", 21 / 9],
    ["Social · Portrait · 4:5", 0.8],
    ["Phone · 9:16", 9 / 16],
  ] as const) {
    await preset.selectOption(label);
    await shape(ratio);
  }
  await page.reload();
  await expect(preset).toHaveValue("Phone · 9:16");
  await page.getByLabel("Fullscreen", { exact: true }).click();
  await shape(9 / 16);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /Switch to Landscape/ }).click();
  await shape(16 / 9);
  await preset.selectOption("Social · Story / Reel · 9:16");
  await expect(page.getByLabel("Width", { exact: true })).toHaveValue("1080");
  await page.getByLabel("Auto display").click();
  await expect(preset).toHaveValue("auto");
  await shape(await page.evaluate(() => screen.width / screen.height));
});

