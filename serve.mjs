// A loopback-only server for a built copy. Static unless team-server.mjs
// explicitly supplies a room handler. No request logging in either mode.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { extname } from "node:path";
import { spawn } from "node:child_process";

const root = new URL("./", import.meta.url);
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
export function serve({ port = 4173, team, origin, ai, open = false } = {}) {
  if (ai && (team || origin)) throw Error("Use the local viewer for AI.");
  // Apply the same allowlist to both launchers. Files saved alongside the
  // installation are private, even when their names use familiar extensions.
  const manifest = JSON.parse(readFileSync(new URL("./team-assets.json", root), "utf8"));
  if (!Array.isArray(manifest) || !manifest.includes("index.html")) throw Error("Incomplete release.");
  const assets = new Set(manifest);
  if (!team) assets.add("team-assets.json");
  const server = createServer(async (req, res) => {
    try {
      const expected = origin || loopback();
      const host = new URL(expected);
      if (
        req.headers.host !== host.host &&
        (team || req.headers.host !== host.host.replace("127.0.0.1", "localhost"))
      )
        return res.writeHead(403).end();
      res.setHeader("Content-Security-Policy", "frame-ancestors 'none'");
      if (ai && (req.url === "/local-ai" || req.url === "/plan-review/local-ai")) {
        await ai.handle(req, res, expected);
        return;
      }
      if (team) {
        if (req.url === "/team-room" || req.url === "/plan-review/team-room") {
          await team.handle(req, res, expected);
          return;
        }
      }
      if (!["GET", "HEAD"].includes(req.method)) throw Error();
      const path =
        new URL(req.url, "http://127.0.0.1").pathname.replace(/^\/(?:plan-review\/)?/, "") || "index.html";
      if (
        !assets.has(path) ||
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
      if (req.method === "HEAD") res.end();
      else if (ai && path === "index.html" && req.headers.host === host.host)
        res.end(
          data
            .toString("utf8")
            .replace("</head>", '<meta name="plan-review-local-ai" content="' + ai.token + '"></head>'),
        );
      else if (team && path === "index.html")
        res.end(
          data.toString("utf8").replace("</head>", '<meta name="plan-review-team" content="v1"></head>'),
        );
      else res.end(data);
    } catch {
      res.writeHead(404).end();
    }
  });
  if (ai) server.on("close", ai.close);
  server.on("error", () => {
    console.error("Cannot start Plan Review. Check the local port.");
    process.exitCode = 1;
  });
  const loopback = () => new URL("http://127.0.0.1:" + server.address().port).origin;
  server.listen(port, "127.0.0.1", () => {
    const url = (origin || loopback()) + "/";
    console.log((team ? "Plan Review team  " : "Plan Review  ") + url + "   Press Ctrl+C to close.");
    if (team) console.log("Rooms stay in memory only. Stopping this server ends all rooms.");
    if (open && process.platform === "win32") {
      spawn("explorer.exe", [url], { detached: true, stdio: "ignore" }).unref();
    }
  });
  return server;
}
export async function serveWindows({ port = 48737, open = false } = {}) {
  if (process.platform !== "win32") throw Error("Use the Windows x64 package for local AI.");
  const appRoot = fileURLToPath(root);
  const { createBridge } = await import("./windows/inference-bridge.mjs");
  const { createModelManager } = await import("./windows/model-manager.mjs");
  const ai = createBridge(appRoot, await createModelManager({ appRoot }));
  return serve({ port, open, ai });
}
if (import.meta.main) {
  try {
    serve({
      port: Number(process.env.PORT || 4173),
      open: process.argv.includes("--open"),
    });
  } catch {
    console.error("Cannot start Plan Review. Extract the complete release and check the port.");
    process.exitCode = 1;
  }
}
