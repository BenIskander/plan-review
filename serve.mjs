// A loopback-only static server for a built copy. No request logs or uploads.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { extname } from "node:path";
import { spawn } from "node:child_process";

const root = new URL("./", import.meta.url);
const port = Number(process.env.PORT || 4173);
const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".csv": "text/csv",
  ".svg": "image/svg+xml",
  ".css": "text/css",
  ".pdf": "application/pdf",
  ".wasm": "application/wasm",
  ".ttf": "font/ttf",
};
const server = createServer(async (req, res) => {
  try {
    if (!["GET", "HEAD"].includes(req.method)) throw Error();
    const path =
      new URL(req.url, "http://127.0.0.1").pathname.replace(/^\/(?:plan-review\/)?/, "") || "index.html";
    if (
      !/^[a-zA-Z0-9_.-]+(?:\/[a-zA-Z0-9_.-]+)*$/.test(path) ||
      path.split("/").some((p) => p.startsWith("."))
    )
      throw Error();
    const data = await readFile(fileURLToPath(new URL(path, root)));
    res.writeHead(200, {
      "Content-Type": types[extname(path)] || "application/octet-stream",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });
    res.end(req.method === "HEAD" ? undefined : data);
  } catch {
    res.writeHead(404).end();
  }
});
server.on("error", () => {
  console.error("Cannot start Plan Review. Check the local port.");
  process.exitCode = 1;
});
server.listen(port, "127.0.0.1", () => {
  const url = "http://127.0.0.1:" + server.address().port + "/";
  console.log("Plan Review  " + url + "   Press Ctrl+C to close.");
  if (process.argv.includes("--open") && process.platform === "win32") {
    spawn("explorer.exe", [url], { detached: true, stdio: "ignore" }).unref();
  }
});
