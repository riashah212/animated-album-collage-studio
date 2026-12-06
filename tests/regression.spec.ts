import { test, expect } from "@playwright/test";
import { pathToFileURL } from "node:url";
const seed = [{ id: "sample", title: "Test", artist: "Artist" }];

test.beforeEach(async ({ page }) => {
  await page.route("https://coverartarchive.org/**", (r) => r.abort());
  await page.route("http://127.0.0.1:49372/**", (r) => r.abort());
});
test("exactly full grid stays unique through random flips in preview and HTML", async ({
  page,
}, info) => {
  await page.goto("/");
  await page.getByLabel("Increase columns").click();
  await page.getByLabel("Animation interval").press("Home");
  async function check() {
    const tiles = page.locator(".wall > [data-slot]");
    await expect(tiles).toHaveCount(18);
    const first = page.locator(".wall");
    await expect
      .poll(() =>
        first.evaluate((el) => el.getAnimations({ subtree: true }).length),
      )
      .toBe(1);
    await page.waitForTimeout(1250);
    return tiles.evaluateAll(
      (nodes) => new Set(nodes.map((n) => n.title)).size,
    );
  }
  const preview = await check();
  const wait = page.waitForEvent("download");
  await page.getByText("Export HTML").click();
  const file = info.outputPath("index.html");
  await (await wait).saveAs(file);
  await page.goto(pathToFileURL(file).href);
  expect([preview, await check()]).toEqual([18, 18]);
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
test("a previous error timer cannot clear a newer message", async ({
  page,
}) => {
  await page.clock.install();
  await page.goto("/");
  async function badDrop() {
    await page.locator(".arrange").evaluate((el) => {
      const dt = new DataTransfer();
      dt.items.add(new File(["bad"], "bad.png", { type: "image/png" }));
      el.dispatchEvent(
        new DragEvent("drop", { dataTransfer: dt, bubbles: true }),
      );
    });
  }
  await badDrop();
  const msg = page.getByText("Choose a readable photo or GIF.");
  await expect(msg).toBeVisible();
  await page.clock.fastForward(3000);
  await badDrop();
  await page.waitForTimeout(150);
  await page.clock.fastForward(1100);
  await expect(msg).toBeVisible({ timeout: 500 });
  await page.clock.fastForward(3000);
  await expect(msg).not.toBeVisible();
});
test("invalid saved target, preset and layout do not crash or distort the canvas", async ({
  page,
}) => {
  await page.addInitScript(
    (album) =>
      localStorage.setItem(
        "after-hours-v1",
        JSON.stringify({
          albums: [album],
          settings: {
            displayMode: "custom",
            target: { width: 30000, height: 1 },
            layout: [{}],
            cols: 2,
            rows: 2,
          },
        }),
      ),
    seed[0],
  );
  await page.goto("/");
  await expect(page.getByLabel("Height", { exact: true })).toHaveValue("720");
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem("after-hours-v1")!).settings.layout,
      ),
    )
    .toBeUndefined();
});
test("corrupt catalog cache alone cannot crash a search", async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "after-hours-catalog-v1",
      JSON.stringify([{ id: "bad", title: 2 }]),
    ),
  );
  await page.route("**/catalog?**", (r) => r.abort());
  await page.goto("/");
  await page.getByPlaceholder("Search artists or albums").fill("Blonde");
  await expect(page.getByLabel("Remove Blonde")).toBeVisible();
});
test("all nine effects rotate all 58 items through 36 slots without duplicate resting tiles", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "after-hours-v1",
      JSON.stringify({
        albums: Array.from({ length: 58 }, (_, i) => ({
          id: "album-" + i,
          artist: "Test",
          title: "Album " + i,
        })),
        settings: { cols: 6, rows: 6, displayMode: "custom", speed: 2 },
      }),
    ),
  );
  await page.goto("/");
  for (const effect of await page
    .getByLabel("Animation effect")
    .locator("option")
    .allTextContents()) {
    if (effect === "Still") continue;
    await page.getByLabel("Animation effect").selectOption(effect);
    const seen = await page.locator(".wall").evaluate(async (el) => {
      const seen = new Set<string>();
      for (let i = 0; i < 90; i++) {
        await new Promise(requestAnimationFrame);
        const slots = Array.from(
          el.querySelectorAll<HTMLElement>(":scope > [data-slot]"),
          (n) => n.dataset.album!,
        );
        if (new Set(slots).size !== 36) throw Error("Duplicate in " + slots);
        slots.forEach((id) => seen.add(id));
        if (seen.size === 58) break;
        for (const a of el.getAnimations({ subtree: true })) a.finish();
      }
      return seen.size;
    });
    expect(seen, effect).toBe(58);
  }
});
