import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  reporter: process.env.GITHUB_ACTIONS ? [["dot"], ["github"]] : undefined,
  use: {
    baseURL: "http://localhost:4173",
    channel: process.env.CHROME_CHANNEL || undefined,
  },
  webServer: {
    command: "npm run preview -- --strictPort",
    url: "http://localhost:4173",
    reuseExistingServer: true,
  },
});
