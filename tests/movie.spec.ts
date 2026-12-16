import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
function tone() {
  const data = Buffer.alloc(44 + 16000);
  data.write("RIFF");
  data.writeUInt32LE(data.length - 8, 4);
  data.write("WAVEfmt ", 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(1, 22);
  data.writeUInt32LE(8000, 24);
  data.writeUInt32LE(16000, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  data.write("data", 36);
  data.writeUInt32LE(16000, 40);
  for (let i = 0; i < 8000; i++)
    data.writeInt16LE(
      Math.round(Math.sin((i * 440 * Math.PI) / 4000) * 15000),
      44 + i * 2,
    );
  return data;
}
test("video mode: 450 photos, soundtrack, long WebM and returning to editor", async ({
  page,
}, info) => {
  test.setTimeout(120000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() =>
    localStorage.setItem(
      "after-hours-v1",
      JSON.stringify({ albums: [], settings: {} }),
    ),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Video mode" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Export movie")).toBeDisabled();
  await dialog
    .locator('input[accept="image/*"]')
    .evaluate((input: HTMLInputElement) => {
      const c = document.createElement("canvas");
      c.width = 90;
      c.height = 60;
      const ctx = c.getContext("2d")!,
        dt = new DataTransfer();
      for (let i = 0; i < 450; i++) {
        ctx.fillStyle = i < 6 ? "red" : i >= 444 ? "blue" : "green";
        ctx.fillRect(0, 0, 90, 60);
        const bytes = Uint8Array.from(atob(c.toDataURL().split(",")[1]), (s) =>
          s.charCodeAt(0),
        );
        dt.items.add(
          new File([bytes], "test-" + i + ".png", { type: "image/png" }),
        );
      }
      input.files = dt.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
  await expect(dialog.getByText("450 images · 75 scenes · 6:15")).toBeVisible({
    timeout: 45000,
  });
  await dialog.getByLabel("Video size").selectOption("854");
  await dialog
    .getByLabel("Background music")
    .setInputFiles({ name: "tone.wav", mimeType: "audio/wav", buffer: tone() });
  await dialog.getByRole("button", { name: "Play", exact: true }).click();
  await expect(
    dialog.getByRole("button", { name: "Pause", exact: true }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Pause", exact: true }).click();
  await dialog.getByLabel("Video timeline").press("End");
  await expect
    .poll(() =>
      dialog
        .locator("canvas")
        .evaluate(
          (c: HTMLCanvasElement) =>
            c.getContext("2d")!.getImageData(10, 10, 1, 1).data[2],
        ),
    )
    .toBeGreaterThan(200);
  const wait = page.waitForEvent("download", { timeout: 80000 });
  await dialog.getByText("Export movie").click();
  const file = info.outputPath("movie.webm");
  await (await wait).saveAs(file);
  const bytes = await readFile(file);
  expect(bytes.includes(Buffer.from("A_OPUS"))).toBe(true);
  const result = await page.evaluate(async (b) => {
    const blob = new Blob([Uint8Array.from(atob(b), (x) => x.charCodeAt(0))], {
      type: "video/webm",
    });
    const v = document.createElement("video");
    v.muted = true;
    v.src = URL.createObjectURL(blob);
    await new Promise((resolve, reject) => {
      v.onloadeddata = resolve;
      v.onerror = reject;
    });
    const c = document.createElement("canvas");
    const ctx = c.getContext("2d")!;
    async function pixel(t: number) {
      await new Promise((r) => {
        v.onseeked = r;
        v.currentTime = t;
      });
      ctx.drawImage(v, 0, 0);
      return Array.from(ctx.getImageData(10, 10, 1, 1).data);
    }
    return {
      duration: v.duration,
      first: await pixel(0.2),
      last: await pixel(373),
      mid: await pixel(120),
    };
  }, bytes.toString("base64"));
  expect(result.duration).toBeCloseTo(375, 1);
  expect(result.first[0]).toBeGreaterThan(200);
  expect(result.mid[1]).toBeGreaterThan(90);
  expect(result.last[2]).toBeGreaterThan(200);
  await dialog.getByText("Close", { exact: true }).click();
  await expect(page.locator(".list .row")).toHaveCount(450);
  expect(errors).toEqual([]);
});
test("silent scene timing, photos-only selection, mobile layout and cancellation", async ({
  page,
}, info) => {
  await page.route("https://coverartarchive.org/**", (r) => r.abort());
  await page.goto("/");
  const buffer = await page.locator("h1").screenshot();
  await page.setViewportSize({ width: 320, height: 700 });
  await page.getByRole("button", { name: "Video mode" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator('input[accept="image/*"]').setInputFiles(
    [1, 2, 3].map((i) => ({
      name: i + ".png",
      mimeType: "image/png",
      buffer,
    })),
  );
  await expect(dialog.getByText("3 images · 1 scene · 0:05")).toBeVisible();
  await expect(dialog.getByLabel("Include in video")).toHaveValue("photos");
  expect(await dialog.evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0);
  await dialog.getByLabel("Images per scene").selectOption("1");
  await dialog.getByLabel("Transition").selectOption("Slide");
  await dialog.getByText("Export movie").click();
  await dialog.getByText("Cancel export").click();
  await expect(dialog.getByText("Export cancelled.")).toBeVisible();
  await dialog.getByLabel("Transition").selectOption("Cut");
  const wait = page.waitForEvent("download");
  await dialog.getByText("Export movie").click();
  const path = info.outputPath("silent.webm");
  await (await wait).saveAs(path);
  const bytes = await readFile(path);
  expect(bytes.includes(Buffer.from("A_OPUS"))).toBe(false);
  const duration = await page.evaluate(async (b) => {
    const v = document.createElement("video");
    v.src = "data:video/webm;base64," + b;
    await new Promise((resolve, reject) => {
      v.onloadedmetadata = resolve;
      v.onerror = reject;
    });
    return v.duration;
  }, bytes.toString("base64"));
  expect(duration).toBeCloseTo(15, 1);
});
test("direct-to-disk export commits playable video in a private test filesystem", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "showSaveFilePicker", {
      value: async () =>
        (await navigator.storage.getDirectory()).getFileHandle("movie.webm", {
          create: true,
        }),
    });
  });
  await page.route("https://coverartarchive.org/**", (r) => r.abort());
  await page.goto("/");
  await page.getByRole("button", { name: "Video mode" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Save directly to disk", { exact: false }).check();
  await dialog.getByLabel("Transition").selectOption("Cut");
  await dialog.getByText("Export movie").click();
  await expect(dialog.getByRole("status")).toContainText(
    "Saved with 18 missing",
    { timeout: 12000 },
  );
  const duration = await page.evaluate(async () => {
    const file = await (
      await (await navigator.storage.getDirectory()).getFileHandle("movie.webm")
    ).getFile();
    const video = document.createElement("video");
    video.src = URL.createObjectURL(file);
    await new Promise((resolve, reject) => {
      video.onloadedmetadata = resolve;
      video.onerror = reject;
    });
    return video.duration;
  });
  expect(duration).toBeCloseTo(15, 1);
});
