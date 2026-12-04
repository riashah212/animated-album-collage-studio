import { test, expect } from "@playwright/test";
test.beforeEach(async ({ page }) => {
  await page.route("https://coverartarchive.org/**", (r) => r.abort());
  await page.goto("/");
});
test("section resets are scoped, reversible, and preserve images", async ({
  page,
}) => {
  await expect(page.locator("h1")).toHaveText("Animated Album Collage Studio");
  await page.getByLabel("Increase columns").click();
  await page.getByLabel("Animation effect").selectOption("Soft crossfade");
  await page.getByLabel("Animation direction").selectOption("Down");
  await page.getByLabel("Animation interval").press("Home");
  await page.getByRole("switch", { name: "Battery saver" }).click();
  await page.getByText("Reset motion", { exact: true }).click();
  await expect(page.getByLabel("Animation effect")).toHaveValue(
    "Flipping covers",
  );
  await expect(page.getByLabel("Animation interval")).toHaveValue("10");
  await expect(page.getByLabel("Animation direction")).toHaveValue(
    "Alternating",
  );
  await expect(
    page.getByRole("switch", { name: "Battery saver" }),
  ).toHaveAttribute("aria-checked", "false");
  const tiles = page.locator(".wall > [data-slot]");
  await expect(tiles).toHaveCount(18);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await page.getByText("Reset canvas", { exact: true }).click();
  await expect(tiles).toHaveCount(15);
  await expect(page.getByLabel("Animation effect")).toHaveValue(
    "Soft crossfade",
  );
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await tiles.first().click();
  const dialog = page.getByRole("dialog", { name: "Edit image" });
  await dialog.getByText("Rotate ↻").click();
  await dialog.getByText("Mirror").click();
  await dialog.getByLabel("Zoom", { exact: true }).press("End");
  await dialog.getByText("Reset image", { exact: true }).click();
  await expect(dialog.getByLabel("Zoom", { exact: true })).toHaveValue("100");
  await dialog.getByText("Apply").click();
  const first = await page.evaluate(
    () => JSON.parse(localStorage.getItem("after-hours-v1")!).albums[0],
  );
  expect(first.rotation).toBeUndefined();
  expect(first.mirror).toBeUndefined();
  await expect(page.locator(".list .row")).toHaveCount(18);
});
test("500 small photos can be imported and restored in a 6 by 6 grid", async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.getByLabel("Increase columns").click();
  for (let i = 0; i < 3; i++) await page.getByLabel("Increase rows").click();
  await page
    .locator("input[type=file]")
    .first()
    .evaluate((el: HTMLInputElement) => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 32;
      const ctx = canvas.getContext("2d")!;
      const files = new DataTransfer();
      for (let i = 0; i < 500; i++) {
        ctx.fillStyle = "hsl(" + i + " 80% 50%)";
        ctx.fillRect(0, 0, 32, 32);
        ctx.fillStyle = "black";
        ctx.fillText(String(i), 1, 15);
        const pixels = Uint8Array.from(
          atob(canvas.toDataURL().split(",")[1]),
          (c) => c.charCodeAt(0),
        );
        files.items.add(
          new File([pixels], "image-" + i + ".png", { type: "image/png" }),
        );
      }
      el.files = files.files;
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
  await page.getByText("Use only these photos").click();
  await expect(page.locator(".list .row")).toHaveCount(500, { timeout: 60000 });
  await page.reload();
  await expect(page.locator(".list .row")).toHaveCount(500);
  await expect(
    page.locator('.wall > [data-slot] > img[src^="blob:"]'),
  ).toHaveCount(36);
});
