// Optional, private review sessions for the built distribution. The static
// launcher and hosted Pages never start this code. Only bind to loopback.
import { readFileSync } from "node:fs";
import { serve } from "./serve.mjs";
import { transact } from "./team-model.js";

const maxBytes = 16 * 1024;
const maxRooms = 32;

function roomService(now) {
  const rooms = new Map();
  function sweep() {
    const time = now();
    for (const [id, slot] of rooms) if (time >= slot.expires) rooms.delete(id);
  }
  async function handle(req, res, origin) {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (req.method !== "POST") return res.writeHead(405, { Allow: "POST" }).end();
    if (
      req.headers.origin !== origin ||
      (req.headers["sec-fetch-site"] && req.headers["sec-fetch-site"] !== "same-origin")
    )
      return res.writeHead(403).end();
    if (
      !/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers["content-type"]) ||
      req.headers["content-encoding"]
    )
      return res.writeHead(415).end();
    if (Number(req.headers["content-length"]) > maxBytes)
      return res.writeHead(413, { Connection: "close" }).end();

    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > maxBytes) return res.writeHead(413, { Connection: "close" }).end();
      chunks.push(chunk);
    }
    let request;
    try {
      request = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
    } catch {
      return res.writeHead(400).end();
    }

    // Keep the read, role/revision check and write synchronous. No room state
    // goes to the client except the role-filtered result of the shared model.
    sweep();
    const code = request?.op?.code;
    const slot = typeof code === "string" ? rooms.get(code.slice(0, 32)) : undefined;
    const { room, result } = transact(slot?.room, request);
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    if (slot) {
      if (!room) rooms.delete(slot.room.id);
      else if (result.kind !== "error") {
        // A valid read (including unchanged) or post proves receipt of a code.
        slot.expires = Infinity;
        slot.room = room;
      }
    } else if (room) {
      if (rooms.size >= maxRooms || rooms.has(room.id))
        return res.end(
          JSON.stringify({ kind: "error", message: "Room limit reached. End a room first." }),
        );
      // Losing the create response must not permanently consume a room slot.
      rooms.set(room.id, { room, expires: now() + 60_000 });
    }
    res.end(JSON.stringify(result));
  }
  return { handle, sweep };
}

// A private HTTPS reverse proxy must preserve Host and Origin. Trust one
// canonical origin from configuration, never a client-supplied proxy header.
export function startTeam({ port = 4174, origin, now = () => performance.now() } = {}) {
  if (origin !== undefined && (!origin.startsWith("https://") || new URL(origin).origin !== origin))
    throw Error("Expected one HTTPS origin.");
  // Do not serve extra documents placed alongside a distribution.
  const manifest = JSON.parse(readFileSync(new URL("./team-assets.json", import.meta.url), "utf8"));
  if (!Array.isArray(manifest) || !manifest.includes("index.html")) throw Error("Incomplete release.");
  const { handle, sweep } = roomService(now);
  const server = serve({ port, origin, team: { assets: new Set(manifest), handle } });
  const timer = setInterval(sweep, 10_000).unref();
  server.once("close", () => clearInterval(timer));
  return server;
}

if (import.meta.main) {
  try {
    startTeam({ port: Number(process.env.PORT || 4174), origin: process.env.TEAM_ORIGIN });
  } catch {
    console.error(
      "Check the complete release folder, PORT and TEAM_ORIGIN. Set one HTTPS origin without a trailing slash or omit it.",
    );
    process.exitCode = 1;
  }
}
