import { test, expect } from "@playwright/test";
import { pathToFileURL } from "node:url";
const seed = [{ id: "sample", title: "Test", artist: "Artist" }];

test.beforeEach(async ({ page }) => {
  await page.route("https://coverartarchive.org/**", (r) => r.abort());
  await page.route("http://127.0.0.1:49372/**", (r) => r.abort());
});
test("reduced motion starts paused and explicit Play works until paused", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const moving = () =>
    page
      .locator(".wall")
      .evaluate((el) =>
        el
          .getAnimations({ subtree: true })
          .some((a) => a.playState === "running"),
      );
  await expect(button("Play")).toBeVisible();
  expect(await moving()).toBe(false);
  await button("Play").click();
  await expect.poll(moving).toBe(true);
  await button("Pause").click();
  await expect.poll(moving).toBe(false);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(button("Play")).toBeVisible();
  await button("Play").click();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(button("Play")).toBeVisible();
  await expect.poll(moving).toBe(false);
});
test("broken framing and cached search rows cannot blank the editor", async ({
  page,
}) => {
  await page.addInitScript((album) => {
    localStorage.setItem(
      "after-hours-v1",
      JSON.stringify({
        albums: [{ ...album, position: 42 }],
        settings: { cols: 1, rows: 1 },
      }),
    );
    localStorage.setItem(
      "after-hours-catalog-v1",
      JSON.stringify([{ id: "bad", title: 3 }]),
    );
  }, seed[0]);
  await page.route("**/catalog?**", (r) => r.abort());
  await page.goto("/");
  await expect(page.locator(".wall [data-slot]").first()).toBeVisible();
  await page.getByPlaceholder("Search artists or albums").fill("Blonde");
  await expect(page.getByLabel("Add Blonde")).toBeVisible();
});
test("invalid catalog entries do not hide valid results", async ({ page }) => {
  await page.route("**/catalog?**", (r) =>
    r.fulfill({
      json: {
        "release-groups": [
          null,
          {
            id: "good",
            title: "Good result",
            "artist-credit": [{ name: "Demo" }],
          },
        ],
      },
    }),
  );
  await page.goto("/");
  await page.getByPlaceholder("Search artists or albums").fill("Demo");
  await expect(page.getByLabel("Add Good result")).toBeVisible();
});
test("rate limit date prevents premature retries and gives feedback", async ({
  page,
}) => {
  let calls = 0;
  await page.route("**/catalog?**", (r) => {
    calls++;
    return r.fulfill({
      status: 429,
      headers: { "Retry-After": new Date(Date.now() + 60000).toUTCString() },
    });
  });
  await page.goto("/");
  await page.getByPlaceholder("Search artists or albums").fill("Demo");
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  expect(calls).toBe(1);
});
test("unresponsive search times out with a retry action", async ({ page }) => {
  await page.route("**/catalog?**", async (r) => {
    await new Promise((resolve) => setTimeout(resolve, 15000));
    await r.abort().catch(() => {});
  });
  await page.goto("/");
  await page.getByPlaceholder("Search artists or albums").fill("Demo");
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible({
    timeout: 12500,
  });
});
test("single image does not offer nonfunctional shuffle or playback", async ({
  page,
}) => {
  await page.addInitScript(
    (album) =>
      localStorage.setItem(
        "after-hours-v1",
        JSON.stringify({ albums: [album], settings: { cols: 1, rows: 1 } }),
      ),
    seed[0],
  );
  await page.goto("/");
  await expect(page.locator(".wall [data-slot]")).toHaveCount(1);
  await expect(
    page.getByRole("button", { name: "Shuffle", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Pause", exact: true }),
  ).toHaveCount(0);
});
