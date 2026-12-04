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
