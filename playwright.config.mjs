import { defineConfig } from "@playwright/test";

const remote = process.env.APP_URL;
const root = "http://127.0.0.1:4173/";
export default defineConfig({
  testDir: "./tests",
  workers: 1,
  retries: 0,
  timeout: 90000,
  expect: { timeout: 15000 },
  use: { viewport: { width: 1440, height: 900 }, acceptDownloads: true, browserName: "chromium" },
  webServer: remote
    ? undefined
    : {
        command: "node dist/serve.mjs",
        url: root,
        reuseExistingServer: false,
        env: { PORT: "4173" },
      },
  projects: remote
    ? [{ name: "published", use: { baseURL: remote } }]
    : [
        { name: "root", use: { baseURL: root } },
        { name: "prefix", use: { baseURL: root + "plan-review/" } },
      ],
});
