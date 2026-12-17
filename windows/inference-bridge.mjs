import { randomBytes } from "node:crypto";
import { checkEvidence, runSummary, SummaryError } from "./inference.mjs";

const maxBytes = 24 * 1024;
const actions = new Set(["status", "summarize", "download", "reuse", "choose", "disable", "remove", "cancel"]);
const statusFields = [
  "ready",
  "enabled",
  "model",
  "bytes",
  "revision",
  "requiredBytes",
  "availableBytes",
  "source",
];

function reply(res, status, value) {
  if (res.destroyed || res.writableEnded) return;
  res
    .writeHead(status, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    })
    .end(JSON.stringify(value));
}

async function readAction(req) {
  if (Number(req.headers["content-length"]) > maxBytes) throw new SummaryError(413, "Request too large.");
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw new SummaryError(413, "Request too large.");
    chunks.push(chunk);
  }
  let data;
  try {
    data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new SummaryError(400, "Invalid local AI request.");
  }
  if (
    !data ||
    !actions.has(data.action) ||
    Object.keys(data).length !== (data.action === "summarize" ? 2 : 1)
  )
    throw new SummaryError(400, "Invalid local AI request.");
  if (data.action === "summarize") checkEvidence(data.evidence);
  return data;
}

export function createBridge(appRoot, manager, infer = runSummary) {
  const token = randomBytes(32).toString("hex");
  let active;
  async function status() {
    const state = await manager.status();
    const allowed = Object.fromEntries(statusFields.map((k) => [k, state[k]]));
    return {
      ...allowed,
      busy: active?.action ?? null,
      received: active?.received ?? 0,
    };
  }
  async function handle(req, res, expected) {
    try {
      const from = req.headers.origin;
      if (
        req.method !== "POST" ||
        req.headers.host !== new URL(expected).host ||
        from !== expected ||
        req.headers["x-plan-review-session"] !== token ||
        (req.headers["sec-fetch-site"] && req.headers["sec-fetch-site"] !== "same-origin")
      )
        throw new SummaryError(403, "Open Local AI from this installation.");
      if (req.headers["content-type"]?.split(";")[0].trim().toLowerCase() !== "application/json")
        throw new SummaryError(415, "Expected a JSON request.");
      const data = await readAction(req);
      if (data.action === "status") return reply(res, 200, await status());
      if (data.action === "cancel") {
        active?.controller.abort();
        return reply(res, 200, { cancelled: true });
      }
      if (active) throw new SummaryError(409, "Local AI is busy. Wait for the current action or cancel it.");
      const job = {
        action: data.action,
        controller: new AbortController(),
        received: 0,
      };
      active = job;
      const timeout = setTimeout(
        () => job.controller.abort(),
        data.action === "summarize" ? 120_000 : 3_600_000,
      );
      const disconnected = () => {
        if (!res.writableEnded) job.controller.abort();
      };
      res.on("close", disconnected);
      const signal = job.controller.signal;
      try {
        signal.throwIfAborted();
        let result;
        if (data.action === "summarize") {
          const model = await manager.resolveModel();
          result = await infer(appRoot, model, data.evidence, signal);
        } else if (["download", "reuse", "choose"].includes(data.action)) {
          await manager[data.action]({
            signal,
            onProgress: ({ received }) => {
              job.received = received;
            },
          });
        } else await manager[data.action]();
        signal.throwIfAborted();
        active = undefined;
        reply(res, 200, result ?? (await status()));
      } finally {
        if (active === job) active = undefined;
        clearTimeout(timeout);
        res.off("close", disconnected);
      }
    } catch (e) {
      if (e instanceof SummaryError) reply(res, e.status, { error: e.message });
      else if (e?.name === "AbortError" || e?.message === "File selection canceled.")
        reply(res, 409, { error: "Local AI action canceled." });
      else if (
        [
          "Insufficient free space for the verified model and staging record.",
          "Model verification failed. Check the file and retry.",
          "Select the complete supported model file.",
          "The verified local model is no longer available. Choose a setup source again.",
          "Install or enable the verified local model in Settings.",
          "Another Plan Review model operation is active. Retry after it finishes.",
        ].includes(e?.message)
      )
        reply(res, 503, { error: e.message });
      else
        reply(res, 503, {
          error:
            "Local AI is unavailable. Check storage, choose a verified file or retry. The evidence report is available.",
        });
    }
  }
  return { token, handle, close: () => active?.controller.abort() };
}
