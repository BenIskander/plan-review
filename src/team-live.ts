import { requestRoom } from "./team-transport.js";
import type { Change, Action, RequestData, RoomView } from "./team-types.js";

// A post may race a read or lose its response after commit. Keep that exact action
// until a receipt is observed. Never replace a newer snapshot with a late read.
export function connection(
  hash: string,
  code: string,
  name: string,
  initial: RoomView,
  listeners: {
    update: (view: RoomView, receipt?: Action, conflict?: boolean) => void;
    state: (status: "live" | "sending" | "retry" | "offline" | "lost", message: string) => void;
    ended: () => void;
  },
) {
  let current = initial,
    closed = false,
    sending = false,
    reading = false;
  let pending: Action | undefined;
  let timer = 0;
  function schedule(delay = 1000) {
    window.clearTimeout(timer);
    if (!closed) timer = window.setTimeout(poll, delay);
  }
  function lose(message: string) {
    closed = true;
    clearTimeout(timer);
    listeners.state("lost", message);
  }
  async function poll() {
    if (closed || sending || reading) return;
    reading = true;
    const since = current.entries.length;
    try {
      const answer = await requestRoom({ hash, op: { kind: "read", code, since } });
      if (closed || sending || current.entries.length !== since) return;
      if (answer.kind === "error") return lose(answer.message);
      if (answer.kind === "view") {
        if (
          answer.view.pages !== initial.pages ||
          answer.view.role !== initial.role ||
          answer.view.entries.length < since
        )
          return lose("The review changed unexpectedly. Rejoin with the matching PDF.");
        current = answer.view;
        const delivered =
          pending &&
          current.entries.some(
            (e) => e.nonce === pending?.nonce && e.name === name && e.role === current.role,
          )
            ? pending
            : undefined;
        if (delivered) {
          pending = undefined;
          listeners.state("live", "");
        }
        listeners.update(current, delivered);
      } else if (answer.kind !== "unchanged") throw Error();
      if (!pending) listeners.state("live", "");
    } catch {
      if (!closed && !pending && !sending && current.entries.length === since)
        listeners.state(
          "offline",
          "Connection interrupted. Showing the last known revision. Reconnecting…",
        );
    } finally {
      reading = false;
      schedule(document.hidden ? 2500 : 1000);
    }
  }
  async function write(op: RequestData["op"]) {
    if (sending || closed) return;
    window.clearTimeout(timer);
    sending = true;
    listeners.state("sending", "Waiting for confirmation…");
    try {
      const answer = await requestRoom({ hash, op });
      if (closed) return;
      if (answer.kind === "ended") {
        closed = true;
        listeners.ended();
        return;
      }
      if (answer.kind === "error") {
        pending = undefined;
        listeners.state("live", answer.message);
        schedule(200);
        return;
      }
      if (
        answer.kind !== "view" ||
        op.kind !== "post" ||
        answer.view.pages !== initial.pages ||
        answer.view.role !== initial.role ||
        answer.view.entries.length < current.entries.length
      )
        throw Error();
      current = answer.view;
      pending = undefined;
      listeners.state("live", "");
      listeners.update(current, op.action, !!answer.conflict);
    } catch {
      if (!closed)
        listeners.state(
          pending ? "retry" : "offline",
          pending
            ? "Delivery unconfirmed. Retry this exact change or wait for an update."
            : "Closure unconfirmed. Check the connection and try again.",
        );
    } finally {
      sending = false;
      schedule();
    }
  }
  function wake() {
    if (!document.hidden) void poll();
  }
  window.addEventListener("online", wake);
  document.addEventListener("visibilitychange", wake);
  schedule(0);
  return {
    post(change: Change) {
      if (pending || sending || closed) return;
      pending = { name, nonce: crypto.randomUUID(), change };
      void write({ kind: "post", code, action: pending });
    },
    retry() {
      if (pending) void write({ kind: "post", code, action: pending });
    },
    end() {
      if (!pending) void write({ kind: "end", code });
    },
    stop() {
      closed = true;
      window.clearTimeout(timer);
      window.removeEventListener("online", wake);
      document.removeEventListener("visibilitychange", wake);
    },
  };
}
