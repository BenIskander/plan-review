import { transact, type Room } from "./team-model.js";
import type { RequestData, ResponseData } from "./team-types.js";

// A static build never probes the network for a server. Only the separate
// team launcher marks its HTML, and no network failure changes storage modes.
export const hosted = !!document.head.querySelector('meta[name="plan-review-team"][content="v1"]');

function openRooms() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("plan-review-rooms", 1);
    let canceled = false;
    request.onupgradeneeded = () => request.result.createObjectStore("rooms", { keyPath: "id" });
    request.onblocked = request.onerror = () => {
      canceled = true;
      reject(Error("Room storage unavailable."));
    };
    request.onsuccess = () => {
      if (canceled) request.result.close();
      else resolve(request.result);
    };
  });
}

// Serialize the entire read/check/write in one transaction, including across
// tabs. A controller can retry the same action after an uncertain result.
async function local(data: RequestData) {
  const db = await openRooms();
  try {
    return new Promise<ResponseData>((resolve, reject) => {
      const op = data.op;
      const tx = db.transaction("rooms", op.kind === "read" ? "readonly" : "readwrite");
      const store = tx.objectStore("rooms");
      let response: ResponseData;
      tx.oncomplete = () => resolve(response);
      tx.onabort = () => reject(Error("Room storage unavailable."));
      function apply(before?: Room) {
        try {
          const { room, result } = transact(before, data);
          response = result;
          if (room === before) return;
          if (!before && room) store.add(room);
          else if (room) store.put(room);
          else if (before) store.delete(before.id);
        } catch {
          tx.abort();
        }
      }
      if (op.kind === "create") apply();
      else {
        const request: IDBRequest<Room | undefined> = store.get(op.code.slice(0, 32));
        request.onsuccess = () => apply(request.result);
      }
    });
  } finally {
    // Existing transactions finish before the connection is released.
    db.close();
  }
}

export async function requestRoom(data: RequestData): Promise<ResponseData> {
  if (!hosted) return local(structuredClone(data));
  const response = await fetch(new URL("./team-room", location.href), {
    method: "POST",
    mode: "same-origin",
    headers: { "Content-Type": "application/json" },
    credentials: "omit",
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(8000),
    body: JSON.stringify(data),
  });
  if (response.ok && response.headers.get("content-type")?.startsWith("application/json")) {
    const result = await response.json();
    if (["view", "unchanged", "ended", "error"].includes(result?.kind)) return result;
  }
  throw Error("Room server unavailable.");
}
