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
test("media downloads decode", async ({ page }, info) => {
  test.setTimeout(45000);
  const data = await page.locator("h1").screenshot();
  await page.locator("input[type=file]").setInputFiles(
    ["one", "two"].map((name) => ({
      name: name + ".png",
      mimeType: "image/png",
      buffer: data,
    })),
  );
  await page.getByText("Use only these photos").click();
  // The modal owns keyboard focus until asynchronous image decoding completes.
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await expect(page.locator(".list .row")).toHaveCount(2);
  await page.getByLabel("Animation effect").selectOption("Flip all together");
  await page.getByLabel("Animation interval").press("Home");
  await expect(page.getByLabel("Animation interval")).toHaveValue("2");

  await page.getByRole("button", { name: "Export media", exact: true }).click();
  for (const type of ["PNG", "JPG", "GIF", "Video"]) {
    await page.getByRole("button", { name: type, exact: true }).click();
    if (["GIF", "Video"].includes(type))
      await page.getByLabel("Recording seconds").press("Home");
    const waiting = page.waitForEvent("download", { timeout: 10000 });
    await page.getByText("Download " + type, { exact: true }).click();
    const d = await waiting,
      path = info.outputPath(d.suggestedFilename());
    await d.saveAs(path);
    const bytes = await readFile(path);
    expect(bytes.length).toBeGreaterThan(500);
    const mime =
      type === "Video"
        ? path.endsWith(".mp4")
          ? "video/mp4"
          : "video/webm"
        : "image/" + (type === "JPG" ? "jpeg" : type.toLowerCase());
    const width = await page.evaluate(
      async (src) => {
        const canvas = document.createElement("canvas");
        canvas.width = 160;
        canvas.height = 90;
        const context = canvas.getContext("2d")!;
        function sample(img: CanvasImageSource) {
          context.drawImage(img, 0, 0, 160, 90);
          return canvas.toDataURL();
        }
        if (src.startsWith("data:video")) {
          const v = document.createElement("video");
          return new Promise<number>((res, rej) => {
            v.muted = true;
            v.onloadeddata = async () => {
              const first = sample(v);
              await v.play();
              v.onended = () =>
                first === sample(v)
                  ? rej(Error("static video"))
                  : res(v.videoWidth);
            };
            v.onerror = () => rej(Error("video"));
            v.src = src;
          });
        }
        const img = new Image();
        img.src = src;
        await img.decode();
        if (src.startsWith("data:image/gif")) {
          document.body.append(img);
          const decoder = new ImageDecoder({
            data: await (await fetch(src)).arrayBuffer(),
            type: "image/gif",
          });
          const first = await decoder.decode({ frameIndex: 0 }),
            last = await decoder.decode({ frameIndex: 7 });
          if (sample(first.image) === sample(last.image))
            throw Error("static GIF");
          first.image.close();
          last.image.close();
          decoder.close();
          img.remove();
        }
        return img.naturalWidth;
      },
      "data:" + mime + ";base64," + bytes.toString("base64"),
    );
    expect(width).toBe(type === "GIF" ? 640 : 1280);
  }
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

test("legacy designs discard retired settings and mobile links reach each tool", async ({
  page,
}, info) => {
  await page.evaluate(() => {
    const key = "after-hours-v1";
    const doc = JSON.parse(localStorage.getItem(key)!);
    Object.assign(doc.settings, {
      locks: [0, 1],
      caption: "removed legacy message",
      textColor: "#ffeedd",
    });
    localStorage.setItem(key, JSON.stringify(doc));
  });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.reload();
  await expect(page.locator("[data-locked],.caption")).toHaveCount(0);
  for (const id of ["library", "canvas", "motion", "wallpaper"]) {
    await page.locator('.mobile-jumps a[href="#' + id + '"]').click();
    await expect(page.locator("#" + id)).toBeInViewport();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    375,
  );
  await page.route("http://127.0.0.1:49372/**", (r) => r.abort());
  const wait = page.waitForEvent("download");
  await page.getByText("Export HTML").click();
  const path = info.outputPath("clean.html");
  await (await wait).saveAs(path);
  expect(await readFile(path, "utf8")).not.toContain("removed legacy message");
});

test("six second GIF preserves timing and motion across several cycles", async ({
  page,
}, info) => {
  const files = await page.evaluate(() =>
    ["red", "blue"].map((color) => {
      const c = document.createElement("canvas");
      c.width = c.height = 40;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 40, 40);
      return c.toDataURL().split(",")[1];
    }),
  );
  await page.locator("input[type=file]").setInputFiles(
    files.map((src, i) => ({
      name: i + ".png",
      mimeType: "image/png",
      buffer: Buffer.from(src, "base64"),
    })),
  );
  await page.getByText("Use only these photos").click();
  // The modal owns keyboard focus until asynchronous image decoding completes.
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await expect(page.locator(".list .row")).toHaveCount(2);
  await page.getByLabel("Animation effect").selectOption("Flip all together");
  await page.getByLabel("Animation interval").press("Home");
  await expect(page.getByLabel("Animation interval")).toHaveValue("2");
  await page.getByRole("button", { name: "Export media" }).click();
  await page.getByRole("button", { name: "GIF", exact: true }).click();
  const wait = page.waitForEvent("download");
  await page.getByText("Download GIF").click();
  const file = info.outputPath("six.gif");
  await (await wait).saveAs(file);
  const frames = await page.evaluate(
    async (data) => {
      const d = new ImageDecoder({
        data: await (await fetch(data)).arrayBuffer(),
        type: "image/gif",
      });
      const c = document.createElement("canvas");
      c.width = 640;
      c.height = 360;
      const ctx = c.getContext("2d")!;
      const samples = [];
      for (const frameIndex of [0, 7, 16, 23, 32, 39, 47]) {
        const { image } = await d.decode({ frameIndex });
        ctx.drawImage(image, 0, 0);
        samples.push({
          pixel: Array.from(ctx.getImageData(10, 20, 1, 1).data),
          end: image.timestamp + image.duration!,
        });
        image.close();
      }
      d.close();
      return samples;
    },
    "data:image/gif;base64," + (await readFile(file)).toString("base64"),
  );
  expect(frames.at(-1)?.end).toBe(6000000);
  for (const i of [0, 2, 4])
    expect(frames[i].pixel).not.toEqual(frames[i + 1].pixel);
});
test("still exports skip hidden artwork and reuse fetched images", async ({
  page,
}) => {
  let calls = 0;
  const body = await page.locator("h1").screenshot();
  await page.route("**/front-500", (r) => {
    calls++;
    return r.fulfill({
      body,
      contentType: "image/png",
      headers: { "Access-Control-Allow-Origin": "*" },
    });
  });
  await page.getByRole("button", { name: "Export media" }).click();
  for (const type of ["PNG", "JPG"]) {
    await page.getByRole("button", { name: type, exact: true }).click();
    const wait = page.waitForEvent("download");
    await page.getByText("Download " + type).click();
    await wait;
    expect(calls).toBe(15);
  }
});

test("orientation preserves custom tile count, respects pending dimensions and hides on square", async ({
  page,
}) => {
  const button = (name: RegExp) => page.getByRole("button", { name });
  const tiles = page.locator(".arrange [data-slot]");
  await page.getByLabel("Increase columns").click();
  await tiles.first().click({ modifiers: ["Shift"] });
  await expect(page.getByText("1 selected", { exact: true })).toBeVisible();
  await button(/Switch to Portrait.*720 × 1280/).click();
  await expect(page.locator(".grips [data-column]")).toHaveCount(3);
  await expect(tiles).toHaveCount(18);
  await expect(page.getByText("Delete selected")).toHaveCount(0);
  await button(/Switch to Landscape/).click();
  await expect(page.locator(".grips [data-column]")).toHaveCount(6);
  await page.getByLabel("Width", { exact: true }).fill("1500");
  await button(/Switch to Portrait.*720 × 1500/).click();
  await expect(page.getByLabel("Height", { exact: true })).toHaveValue("1500");
  await page
    .getByLabel("Aspect ratio preset")
    .selectOption("Social · Square · 1:1");
  await expect(page.locator(".orientation")).toHaveCount(0);
});
test("single photo can tile after using smart layout", async ({ page }) => {
  await page.getByLabel("Layout", { exact: true }).selectOption("smart");
  await page.locator("input[type=file]").setInputFiles({
    name: "one.png",
    mimeType: "image/png",
    buffer: await page.locator("h1").screenshot(),
  });
  await page.getByText("Use only this photo", { exact: true }).click();
  await page.getByText("Tile photo", { exact: true }).click();
  await expect(page.locator(".wall img")).toHaveCount(15);
});
test("storage-blocked sessions still open and can switch themes", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() =>
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("Blocked", "SecurityError");
      },
    }),
  );
  await page.reload();
  await expect(page.getByText(/Auto-save is unavailable/)).toBeVisible();
  await page.getByTitle("Switch to light mode").click();
  await expect(page.getByTitle("Switch to dark mode")).toBeVisible();
  expect(errors).toEqual([]);
});
test("cancelled background edits do not displace the last undo step", async ({
  page,
}) => {
  await page.getByLabel("Increase columns").click();
  await page.locator(".appearance summary").click();
  await page.getByRole("button", { name: "Background color" }).click();
  await page.getByRole("spinbutton", { name: "Red", exact: true }).fill("182");
  await page.locator(".rgb").getByText("Cancel").click();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator(".wall [data-slot]")).toHaveCount(15);
  await expect(page.locator(".arrange .wall")).toHaveCSS(
    "background-color",
    "rgb(36, 25, 26)",
  );
});
test("flip by row stays horizontal even after choosing a vertical direction", async ({
  page,
}) => {
  await page.getByLabel("Animation direction").selectOption("Up");
  await page.getByLabel("Animation effect").selectOption("Flip by row");
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await expect
    .poll(() =>
      page
        .locator(".wall [data-slot]")
        .evaluateAll((nodes) =>
          nodes.flatMap((el, i) => (el.getAnimations().length ? [i] : [])),
        ),
    )
    .toEqual([0, 1, 2, 3, 4]);
});
test("background previews native, hex and RGB edits, rolls back on Escape and saves one undo step", async ({
  page,
}) => {
  const wall = page.locator(".arrange .wall");
  const open = page.getByRole("button", { name: "Background color" });
  await page.locator(".appearance summary").click();
  await open.click();
  await page.locator(".rgb input[type=color]").fill("#ff0022");
  await expect(wall).toHaveCSS("background-color", "rgb(255, 0, 34)");
  await page.keyboard.press("Escape");
  await expect(wall).toHaveCSS("background-color", "rgb(36, 25, 26)");
  await open.click();
  const hex = page.getByLabel("Hex", { exact: true });
  await hex.fill("oops");
  await expect(page.getByRole("button", { name: "Done" })).toBeDisabled();
  await hex.fill("33aaff");
  await expect(wall).toHaveCSS("background-color", "rgb(51, 170, 255)");
  await page.getByLabel("Green slider").press("Home");
  await expect(wall).toHaveCSS("background-color", "rgb(51, 0, 255)");
  await page.getByRole("button", { name: "Done" }).click();
  await expect(wall).toHaveCSS("background-color", "rgb(51, 0, 255)");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(wall).toHaveCSS("background-color", "rgb(36, 25, 26)");
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await page.reload();
  await expect(wall).toHaveCSS("background-color", "rgb(51, 0, 255)");
});
test("batch replace keeps selection order, other tiles and one undo step", async ({
  page,
}) => {
  const tiles = page.locator(".arrange [data-slot]");
  const titles = () => tiles.evaluateAll((nodes) => nodes.map((n) => n.title));
  const before = await titles();
  const buffer = await page.locator("h1").screenshot();
  await page.getByText("Select multiple").click();
  for (const i of [4, 1, 7]) await tiles.nth(i).click();
  await page.getByText("Replace selected").click();
  const dialog = page.getByRole("dialog", { name: "Replace selected tiles" });
  await dialog.locator("input[type=file]").setInputFiles(
    ["First", "Second"].map((name) => ({
      name: name + ".png",
      mimeType: "image/png",
      buffer,
    })),
  );
  await dialog.getByRole("searchbox").fill("Born to Die");
  await dialog.getByTitle("Choose Born to Die", { exact: true }).click();
  await dialog.getByText("Apply replacements").click();
  await expect(dialog).not.toBeVisible();
  const after = await titles();
  expect(after[4]).toContain("First");
  expect(after[1]).toContain("Second");
  expect(after[7]).toContain("Born to Die");
  before.forEach((title, i) => {
    if (![4, 1, 7].includes(i)) expect(after[i]).toEqual(title);
  });
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(titles).toEqual(before);
});
