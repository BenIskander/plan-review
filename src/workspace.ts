import { el, btn, narrow } from "./viewer.js";
import { icon } from "./icons.js";

const commands = [
  ["markup", "Mark up", "edit", "M"],
  ["takeoff", "Measure", "measure", "Q"],
  ["symbols", "Visual search", "search", "V"],
  ["control", "Control", "layers", "D"],
  ["projects", "Projects", "folder", ""],
  ["find", "Find", "search", ""],
  ["pagesTool", "Pages", "index", ""],
  ["split", "Split", "swipe", ""],
  ["compare", "Compare", "layers", ""],
  ["align", "Align", "align", "A"],
  ["wsPropsToggle", "Properties", "panel", "P"],
] as const;
const key = "plan-review.ui.v1";
const defaults = () => ({
  theme: "light",
  compact: false,
  shortcuts: true,
  left: 274,
  right: 286,
  fold: false,
  properties: false,
  pins: ["markup", "takeoff", "symbols", ""],
});
type Settings = ReturnType<typeof defaults>;
const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
const unique = (picks: string[]) =>
  picks.map((id, i) => (picks.indexOf(id) === i && commands.some((c) => c[0] === id) ? id : ""));
// Keep preferences strictly separate from project data, titles and file names.
function read(): Settings {
  const base = defaults();
  const raw = localStorage.getItem(key);
  if (!raw) return base;
  let saved: Settings;
  try {
    saved = JSON.parse(raw);
  } catch {
    return base;
  }
  if (!saved || typeof saved !== "object") return base;
  for (const id of ["compact", "shortcuts", "fold", "properties"] as const)
    if (typeof saved[id] === "boolean") base[id] = saved[id];
  if (["light", "system", "dark"].includes(saved.theme)) base.theme = saved.theme;
  if (Number.isInteger(saved.left)) base.left = clamp(saved.left, 264, 450);
  if (Number.isInteger(saved.right)) base.right = clamp(saved.right, 250, 420);
  if (Array.isArray(saved.pins) && saved.pins.length === 4) base.pins = unique(saved.pins);
  return base;
}
export type Details = {
  role: string;
  name: string;
  id: string;
  file: string;
  page: number;
  revision: string;
  mode: string;
  rotation: number;
  fit: string;
  note: string;
  marks: number;
  layers: number;
  items: number;
  counts: number;
  scale?: string;
  zones: number;
};
const select = (id: string) => el(id) as HTMLSelectElement;
const panel = el("wsProps"),
  setup = el("wsDialog") as HTMLDialogElement,
  root = document.documentElement;
const overlay = matchMedia("(max-width:1259px)");
const dark = matchMedia("(prefers-color-scheme: dark)");
const keys = el("wsKeys") as HTMLInputElement;
function describeList(id: string, fields: [string, string | number][]) {
  const children = fields.flatMap(([label, value]) => {
    const name = document.createElement("dt"),
      data = document.createElement("dd");
    name.textContent = label;
    data.textContent = String(value);
    return [name, data];
  });
  el(id).replaceChildren(...children);
}

export function installWorkspace() {
  let preferences = defaults(),
    durable = true;
  try {
    preferences = read();
  } catch {
    durable = false;
  }
  function status() {
    el("wsSaved").textContent = durable
      ? "Settings apply immediately in this browser. Use Projects to save drawings."
      : "Settings apply in this tab only. Browser storage is unavailable.";
  }
  function write(field?: keyof Settings) {
    try {
      // Other windows may have changed unrelated fields. Only Reset replaces the entire layout.
      const next = field ? { ...read(), [field]: preferences[field] } : preferences;
      localStorage.setItem(key, JSON.stringify(next));
      durable = true;
    } catch {
      durable = false;
    }
    status();
  }
  function appearance() {
    root.dataset.theme =
      preferences.theme === "system" ? (dark.matches ? "dark" : "light") : preferences.theme;
    root.classList.toggle("wsCompact", preferences.compact);
    document.querySelector('meta[name="color-scheme"]')?.setAttribute("content", root.dataset.theme);
  }
  dark.addEventListener("change", appearance);
  const drawing = document.querySelector<HTMLElement>(".workspace")!;
  function layers() {
    const covered = !el("wsShade").hidden;
    el("index").inert = covered;
    drawing.inert = covered || !el("veil").hidden;
  }
  function drawer(open: boolean, remember = false) {
    if (open && overlay.matches) properties(false);
    if (!open && el("index").contains(document.activeElement)) btn("drawer").focus();
    document.body.classList.toggle("fold", !open);
    btn("drawer").setAttribute("aria-expanded", String(open));
    el("veil").hidden = !(open && narrow.matches);
    layers();
    if (remember && !narrow.matches) {
      preferences.fold = !open;
      write("fold");
    }
    sizes();
  }
  function properties(open: boolean, remember = false) {
    if (open && narrow.matches) drawer(false);
    if (!open && panel.contains(document.activeElement)) btn("wsPropsToggle").focus();
    panel.hidden = !open;
    el("wsShade").hidden = !(open && overlay.matches);
    layers();
    btn("wsPropsToggle").setAttribute("aria-expanded", String(open));
    if (remember && !overlay.matches) {
      preferences.properties = open;
      write("properties");
    }
    if (open && overlay.matches) btn("wsHide").focus({ preventScroll: true });
    sizes();
  }
  function restore() {
    drawer(!narrow.matches && !preferences.fold);
    properties(!overlay.matches && preferences.properties);
  }
  function dismissPanel() {
    if (overlay.matches && !panel.hidden) properties(false);
    else if (narrow.matches && !document.body.classList.contains("fold")) drawer(false);
    else return false;
    return true;
  }
  const left = el("wsLeft"),
    right = el("wsRight");
  function sizes() {
    const maxLeft = narrow.matches ? 450 : clamp(innerWidth - 720, 264, 450);
    const lw = Math.min(maxLeft, preferences.left);
    const leftSpace = document.body.classList.contains("fold") ? 0 : lw;
    const maxRight = overlay.matches ? 420 : clamp(innerWidth - leftSpace - 680, 250, 420);
    const rw = Math.min(maxRight, preferences.right);
    root.style.setProperty("--rail", lw + "px");
    root.style.setProperty("--properties", rw + "px");
    for (const [grip, min, max, now] of [
      [left, 264, maxLeft, lw],
      [right, 250, maxRight, rw],
    ] as const) {
      grip.setAttribute("aria-valuemin", String(min));
      grip.setAttribute("aria-valuemax", String(max));
      grip.setAttribute("aria-valuenow", String(now));
      grip.setAttribute("aria-valuetext", now + " pixels");
    }
  }
  function grip(handle: HTMLElement, side: "left" | "right") {
    const sign = side === "left" ? 1 : -1;
    const width = () => Number(handle.getAttribute("aria-valuenow"));
    const resize = (v: number) => {
      preferences[side] = clamp(
        Math.round(v),
        Number(handle.getAttribute("aria-valuemin")),
        Number(handle.getAttribute("aria-valuemax")),
      );
      sizes();
    };
    let drag: { x: number; w: number; id: number } | undefined;
    handle.onpointerdown = (e) => {
      if (e.button !== 0 || drag) return;
      handle.setPointerCapture(e.pointerId);
      drag = { x: e.clientX, w: width(), id: e.pointerId };
      root.classList.add("wsResizing");
    };
    handle.onpointermove = (e) => {
      if (drag?.id === e.pointerId) resize(drag.w + sign * (e.clientX - drag.x));
    };
    handle.onlostpointercapture = (e) => {
      if (drag?.id !== e.pointerId) return;
      drag = undefined;
      root.classList.remove("wsResizing");
      write(side);
    };
    handle.ondblclick = () => {
      resize(defaults()[side]);
      write(side);
    };
    handle.onkeydown = (e) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      const delta = (e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 40 : 10);
      resize(e.key === "Home" ? 0 : e.key === "End" ? Infinity : width() + sign * delta);
      write(side);
    };
  }
  grip(left, "left");
  grip(right, "right");
  window.addEventListener("resize", sizes);
  narrow.addEventListener("change", restore);
  overlay.addEventListener("change", restore);
  btn("drawer").onclick = () => drawer(document.body.classList.contains("fold"), true);
  btn("veil").onclick = () => drawer(false);
  btn("wsPropsToggle").onclick = () => properties(panel.hidden, true);
  btn("wsHide").onclick = btn("wsShade").onclick = () => properties(false, true);
  btn("wsOpen").onclick = () => {
    status();
    setup.showModal();
  };
  btn("wsHelp").onclick = () => {
    setup.close();
    btn("help").click();
  };
  btn("wsDone").onclick = () => setup.close();
  const slots = preferences.pins.map((_, i) => {
    const slot = document.createElement("select");
    slot.setAttribute("aria-label", "Pinned tool " + (i + 1));
    slot.append(new Option("None", ""), ...commands.map(([value, label]) => new Option(label, value)));
    slot.onchange = () => {
      const prior = preferences.pins[i],
        duplicate = preferences.pins.indexOf(slot.value);
      if (slot.value && duplicate >= 0) preferences.pins[duplicate] = prior;
      preferences.pins[i] = slot.value;
      toolbar();
      write("pins");
    };
    const field = document.createElement("label");
    field.append(String(i + 1), slot);
    el("wsSlots").append(field);
    return slot;
  });
  function trigger(id: string) {
    setup.close();
    if (overlay.matches && id !== "wsPropsToggle" && !panel.hidden) properties(false);
    if (narrow.matches && !document.body.classList.contains("fold")) drawer(false);
    btn(id).click();
  }
  function update() {
    for (const button of document.querySelectorAll<HTMLButtonElement>("[data-command]"))
      button.disabled = btn(button.dataset.command!).disabled;
  }
  function toolbar() {
    const pins = el("wsPins"),
      launch = el("wsLaunch");
    pins.replaceChildren();
    launch.replaceChildren();
    const tool = (entry: (typeof commands)[number]) => {
      const [id, label, symbol, shortcut] = entry;
      const button = document.createElement("button");
      button.dataset.command = id;
      button.title = label + (shortcut && preferences.shortcuts ? " (" + shortcut + ")" : "");
      button.setAttribute("aria-label", "Quick tool · " + label);
      const text = document.createElement("span");
      text.textContent = label;
      button.append(icon(symbol), text);
      button.onclick = () => trigger(id);
      return button;
    };
    for (const entry of commands) launch.append(tool(entry));
    for (const [i, id] of preferences.pins.entries()) {
      slots[i].value = id;
      const entry = commands.find((cmd) => cmd[0] === id);
      if (entry) pins.append(tool(entry));
    }
    select("wsTheme").value = preferences.theme;
    select("wsDensity").value = preferences.compact ? "compact" : "regular";
    keys.checked = preferences.shortcuts;
    update();
  }
  select("wsTheme").onchange = () => {
    preferences.theme = select("wsTheme").value;
    appearance();
    write("theme");
  };
  select("wsDensity").onchange = () => {
    preferences.compact = select("wsDensity").value === "compact";
    appearance();
    write("compact");
  };
  keys.onchange = () => {
    preferences.shortcuts = keys.checked;
    toolbar();
    write("shortcuts");
  };
  btn("wsReset").onclick = () => {
    preferences = defaults();
    appearance();
    toolbar();
    restore();
    write();
  };
  for (const [id, action] of Object.entries({
    wsReview: "review",
    wsAlign: "align",
    wsSymbols: "symbols",
    wsMarkup: "markup",
    wsTakeoff: "takeoff",
  })) {
    btn(id).onclick = () => trigger(action);
  }
  // Tab navigation may reveal only the left edge of a horizontally
  // scrolled control. Show the complete choice, including the focus ring.
  document.addEventListener("focusin", ({ target }) => {
    if (
      target instanceof HTMLElement &&
      target.matches("#tTools button:focus-visible, .dcScroll :focus-visible")
    ) {
      target.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  });
  function details(info: Details) {
    el("wsName").textContent = info.name;
    el("wsSource").textContent = info.role + " · Page " + info.page;
    el("wsNumber").textContent = info.id;
    describeList("wsMeta", [
      ["Document", info.file],
      ["Revision", info.revision],
      ["Paper", el("size").textContent || ""],
      ["View", info.mode + " · " + info.rotation + "°"],
      ["Alignment", info.fit],
    ]);
    el("wsAdvice").textContent = info.note;
    btn("wsReview").disabled = btn("review").disabled;
    btn("wsAlign").disabled = btn("align").disabled;
    btn("wsReview").title = "Review the incoming page";
    el("wsScale").textContent =
      (info.scale ? "Scale · " + info.scale : "Page scale uncalibrated") +
      (info.zones ? " · " + info.zones + " scale regions" : "");
    describeList("wsCounts", [
      ["Markups", info.marks],
      ["Layers", info.layers],
      ["Takeoff items", info.items],
      ["Count items", info.counts],
    ]);
    update();
  }
  appearance();
  toolbar();
  restore();
  return {
    drawer,
    restore,
    escape: dismissPanel,
    details,
    properties,
    shortcuts: () => preferences.shortcuts,
  };
}
