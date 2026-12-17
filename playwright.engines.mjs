import { defineConfig } from "@playwright/test";
import base from "./playwright.config.mjs";

// Repeat actual product workflows on independent engines. Keep the Chromium
// matrix (including CDP touch emulation) intact in the normal suite.
const workflows = [
  "Alder Court · exact CSV",
  "Production ·",
  "Addendum brief ·",
  "Mill Creek ·",
  "Field brief ·",
  "Viewer upgrade ·",
  "Install · launch the actual viewer",
  "A-101 · real pixel differences",
  "Alignment · cropped, rotated",
  "Management · scanned text",
  "Management · 240 large sheets",
  "Page tools · extract",
  "Comparison batch · reconcile",
  "Markup session · rotate",
  "Markup outputs · edit stamps",
  "Takeoff · net concrete volume",
  "Integration ·",
  "Takeoff · fixture counts",
  "Index · bookmark",
  "Index · retire",
  "Issue reports · filtered punch list",
  "Control · keep Addendum",
  "Workspace · loading recent",
  "Workspace · recover files",
  "Workspace · interrupted autosave",
  "Workspace · failing to index",
  "Visual search · review a lookalike",
  "Workspace · filtered sheet actions",
  "Review · offline field coordination",
  "Insights · AP-17 evidence",
  "Insights · search pins",
  "Intelligence · immediate repeat",
];
const site = "http://127.0.0.1:4187/";
export default defineConfig({
  ...base,
  grep: new RegExp(workflows.join("|")),
  outputDir: "test-results/engines",
  webServer: process.env.APP_URL
    ? undefined
    : {
        command: "node dist/serve.mjs",
        env: { PORT: "4187" },
        url: site,
        reuseExistingServer: false,
      },
  projects: ["firefox", "webkit"].map((browserName) => ({
    // Integer mouse coordinates on these engines. At this height A-101
    // fits at 1:3 CSS pixels per point for exact takeoff intervals.
    name: browserName,
    use: {
      browserName,
      viewport: { width: 1440, height: 884 },
      baseURL: process.env.APP_URL || site + "plan-review/",
    },
  })),
});
