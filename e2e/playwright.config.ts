import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  timeout: 30_000,
  retries: 0,
  use: {
    baseURL: "http://localhost:5173",
    headless: true,
  },
  webServer: [
    {
      command: "pnpm --filter @omnichat/api dev",
      port: 3001,
      reuseExistingServer: true,
      timeout: 30_000,
    },
    {
      command: "pnpm --filter @omnichat/web dev",
      port: 5173,
      reuseExistingServer: true,
      timeout: 30_000,
    },
  ],
});
