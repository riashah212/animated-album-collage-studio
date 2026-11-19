import { test, expect } from "@playwright/test";
import { pathToFileURL } from "node:url";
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
