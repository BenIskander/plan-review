import { test, expect } from "@playwright/test";
import { createServer } from "node:http";
import { once } from "node:events";
import { createBridge } from "../windows/inference-bridge.mjs";
import { checkEvidence, selectSummary } from "../windows/inference.mjs";

const notes = [
  { id: "N-4", text: "Do not demolish the existing fire partition." },
  { id: "D-12", text: "Opening width changes from 8 ft 4 in to 8 ft 8 in." },
];

test("Local AI · summaries preserve cited dimensions and negations, or fail closed", () => {
  const selected = selectSummary('{"summary":[2,1],"fieldCheck":"verify"}', checkEvidence(notes));
  expect(selected.summary).toBe(notes[1].text + " " + notes[0].text);
  expect(selected.sourceIds).toEqual(["D-12", "N-4"]);
  for (const invalid of [
    '{"summary":[2,1],"fieldCheck":"none","text":"Demolish the partition"}',
    '{"summary":[3],"fieldCheck":"none"}',
    '{"summary":[1,1],"fieldCheck":"none"}',
    '{"summary":[],"fieldCheck":"none"}',
    '{"summary":["2"],"fieldCheck":"none"}',
    '{"summary":[1],"fieldCheck":"Order the material now"}',
    '{"summary":',
  ])
    expect(() => selectSummary(invalid, notes)).toThrow(/unusable summary/);
  for (const invalid of [
    [notes[0], notes[0]],
    [{ id: "N-4", text: "" }],
    [],
    [{ id: "D-12", text: "x".repeat(401) }],
  ])
    expect(() => checkEvidence(invalid)).toThrow(/cited findings/);
});

async function boundary(manager, infer, verify) {
  const ai = createBridge("fixture", manager, infer);
  const server = createServer((req, res) => ai.handle(req, res, base));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port;
  const send = (action, overrides = {}, options = {}) =>
    fetch(base + "/local-ai", {
      method: "POST",
      body: JSON.stringify(action),
      headers: {
        "content-type": "application/json",
        origin: base,
        "x-plan-review-session": ai.token,
        ...overrides,
      },
      ...options,
    });
  try {
    await verify(send);
  } finally {
    ai.close();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

test("Local AI · only the installed session can explicitly start a bounded action", async () => {
  let downloads = 0,
    runs = 0;
  const manager = {
    status: async () => ({
      ready: true,
      model: "Qwen3-1.7B Q8_0",
      source: "managed",
      path: "PRIVATE",
    }),
    resolveModel: async () => "PRIVATE",
    download: async () => {
      downloads++;
    },
  };
  await boundary(
    manager,
    async (_root, _model, rows) => {
      runs++;
      return selectSummary('{"summary":[1],"fieldCheck":"none"}', rows);
    },
    async (send) => {
      const state = await (await send({ action: "status" })).json();
      expect(state).toMatchObject({ ready: true, busy: null, received: 0 });
      expect(JSON.stringify(state)).not.toContain("PRIVATE");
      for (const headers of [
        { origin: "https://example.invalid" },
        { "x-plan-review-session": "missing" },
        { "sec-fetch-site": "cross-site" },
      ])
        expect((await send({ action: "download" }, headers)).status).toBe(403);
      expect((await send({ action: "choose", path: "private" })).status).toBe(400);
      expect((await send({ action: "download", url: "https://example.invalid" })).status).toBe(400);
      expect((await send({ action: "summarize", evidence: Array(7).fill(notes[0]) })).status).toBe(400);
      expect((await send({ action: "status", padding: " ".repeat(25000) })).status).toBe(413);
      const result = await send({ action: "summarize", evidence: notes });
      expect(result.status).toBe(200);
      expect(result.headers.get("access-control-allow-origin")).toBeNull();
      expect(await result.json()).toMatchObject({
        summary: notes[0].text,
        sourceIds: [notes[0].id],
      });
      expect(downloads).toBe(0);
      expect(runs).toBe(1);
    },
  );
});

test("Local AI · cancellation exposes progress and releases the action for retry", async () => {
  const started = Promise.withResolvers();
  let attempts = 0;
  const manager = {
    status: async () => ({ ready: false }),
    download: async ({ signal, onProgress }) => {
      if (++attempts > 1) return;
      onProgress({ received: 37, total: 100 });
      started.resolve();
      await new Promise((_, reject) =>
        signal.addEventListener("abort", () => reject(signal.reason), {
          once: true,
        }),
      );
    },
  };
  await boundary(manager, null, async (send) => {
    const waiting = send({ action: "download" });
    await started.promise;
    expect(await (await send({ action: "status" })).json()).toMatchObject({
      busy: "download",
      received: 37,
    });
    expect((await send({ action: "remove" })).status).toBe(409);
    expect((await send({ action: "cancel" })).status).toBe(200);
    expect((await waiting).status).toBe(409);
    expect((await send({ action: "download" })).status).toBe(200);
    expect(attempts).toBe(2);
  });
});
