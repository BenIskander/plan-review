type LocalState = {
  ready: boolean;
  enabled: boolean;
  model: string;
  bytes: number;
  revision: string;
  requiredBytes: number;
  availableBytes: number;
  source: string;
  received?: number;
  busy?: string | null;
};
const token = document.querySelector<HTMLMetaElement>('meta[name="plan-review-local-ai"]')?.content;
if (token && location.protocol === "http:" && ["localhost", "127.0.0.1"].includes(location.hostname)) {
  installLocalSettings(token);
}
function installLocalSettings(token: string) {
  const anchor = document.getElementById("wsHelp");
  if (!anchor) return;
  const launch = document.createElement("button");
  launch.textContent = "Local AI";
  anchor.after(launch);
  const dialog = document.createElement("dialog");
  dialog.setAttribute("aria-labelledby", "localAIHeading");
  dialog.innerHTML = `<div class="dialogTitle"><h2 id="localAIHeading">Local AI</h2><button type="button" data-action="close">Close</button></div>
    <div class="wsSection"><h3>Qwen3-1.7B · Q8_0</h3><p>Summarize drawing revisions on this computer. Your plans stay on this device.</p>
    <p data-state role="status">Checking the installed model…</p><p data-space></p>
    <progress aria-label="Model transfer" hidden></progress>
    <p data-feedback role="status"></p>
    <div class="wsFoot"><button type="button" data-action="download">Install local AI now</button>
    <button type="button" data-action="choose">Use an existing model file</button>
    <button type="button" data-action="cancel" hidden>Cancel transfer</button></div>
    <p>Installing downloads the verified model once from Hugging Face, approximately 1.83 GB. You can also choose the supported GGUF from a USB drive.</p>
    <div class="wsFoot"><button type="button" data-action="disable">Disable AI</button>
    <button type="button" data-action="remove">Remove managed model…</button></div>
    <div data-confirm hidden><p>Remove this installation’s managed model? Plan Review keeps shared models used by other installations and preserves source files.</p><button type="button" data-action="confirm">Remove model</button> <button type="button" data-action="keep">Keep model</button></div>
    </div>`;
  document.body.append(dialog);
  const get = <T extends HTMLElement>(q: string) => dialog.querySelector<T>(q)!;
  const btn = (action: string) => get<HTMLButtonElement>('[data-action="' + action + '"]');
  const feedback = get("[data-feedback]"),
    bar = get<HTMLProgressElement>("progress");
  const size = (n: number) => (Number.isFinite(n) ? (n / 1e9).toFixed(2) + " GB" : "unknown");
  let running = false,
    generation = 0,
    pendingPoll = false;
  async function send(action: string): Promise<LocalState> {
    const response = await fetch("/local-ai", {
      method: "POST",
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
      headers: { "Content-Type": "application/json", "X-Plan-Review-Session": token },
      body: JSON.stringify({ action }),
    });
    const data = await response.json();
    if (!response.ok)
      throw Error(typeof data.error === "string" ? data.error : "Local AI could not complete the operation.");
    return data;
  }
  function show(data: LocalState) {
    const busy = ["download", "choose"].includes(data.busy || "");
    get("[data-state]").textContent = data.ready
      ? "Ready · " + data.model + " · " + (data.source === "bundled" ? "Offline bundle" : "Managed model")
      : "Standard report available · Local AI is off or needs setup.";
    get("[data-space]").textContent =
      "Model " +
      size(data.bytes) +
      " · Additional space needed " +
      size(data.requiredBytes) +
      " · Available " +
      size(data.availableBytes) +
      (data.revision ? " · Revision " + data.revision.slice(0, 8) : "");
    bar.hidden = !busy;
    bar.max = data.bytes;
    bar.value = data.received || 0;
    if (busy)
      get("[data-state]").textContent = "Preparing model · " + size(bar.value) + " of " + size(data.bytes);
    if (data.source !== "none" && !data.enabled) btn("download").textContent = "Enable verified model";
    else if (data.ready) btn("download").textContent = "Model installed";
    else if (btn("download").textContent !== "Retry installation")
      btn("download").textContent = "Install local AI now";
    btn("download").disabled = running || !!data.busy || data.ready;
    btn("choose").disabled = running || !!data.busy;
    btn("disable").disabled = running || !!data.busy || !data.enabled;
    btn("remove").disabled = running || !!data.busy;
    btn("cancel").hidden = !busy;
  }
  async function poll() {
    const id = generation;
    if (pendingPoll) return;
    pendingPoll = true;
    try {
      const data = await send("status");
      if (id === generation && dialog.open) show(data);
    } catch {
      if (id === generation && dialog.open)
        get("[data-state]").textContent =
          "Local status unavailable. Reopen Plan Review from its Windows launcher.";
    } finally {
      pendingPoll = false;
      if (id !== generation && dialog.open) void poll();
    }
  }
  let timer = 0;
  launch.onclick = () => {
    dialog.showModal();
    get("[data-confirm]").hidden = true;
    feedback.textContent = "";
    void poll();
    timer = window.setInterval(() => {
      void poll();
    }, 1200);
  };
  dialog.onclose = () => {
    window.clearInterval(timer);
    launch.focus();
  };
  dialog.addEventListener("click", async (e) => {
    const action = (e.target as HTMLElement).closest("button")?.dataset.action;
    if (!action) return;
    if (action === "close") {
      dialog.close();
      return;
    }
    if (action === "remove" || action === "keep") {
      get("[data-confirm]").hidden = action === "keep";
      btn(action === "remove" ? "keep" : "remove").focus();
      return;
    }
    if (action === "cancel") {
      try {
        await send("cancel");
      } catch {
        feedback.textContent = "Cancellation could not be confirmed.";
      }
      return;
    }
    if (running) return;
    running = true;
    generation++;
    get("[data-confirm]").hidden = true;
    for (const a of ["download", "choose", "disable", "remove"]) btn(a).disabled = true;
    feedback.textContent =
      action === "choose"
        ? "Choose the supported GGUF file in Windows."
        : action === "download"
          ? "Verifying available storage and model…"
          : "Updating local AI…";
    try {
      await send(action === "confirm" ? "remove" : action);
      feedback.textContent = "Local AI settings updated.";
    } catch (err) {
      feedback.textContent =
        err instanceof Error ? err.message : "Setup interrupted. Retry or choose a model file.";
      btn("download").textContent = "Retry installation";
    } finally {
      running = false;
      generation++;
      await poll();
    }
  });
}
