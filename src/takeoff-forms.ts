import { el, btn } from "./viewer.js";
import { measure } from "./takeoff-geometry.js";
import { priceRow } from "./takeoff-cost.js";
import { presets, toMetres, numberText, money } from "./takeoff-model.js";
import type { Unit, Item, TakePage, Scale } from "./takeoff-types.js";

const field = (id: string) => el(id) as HTMLInputElement;
const select = (id: string) => el(id) as HTMLSelectElement;
const modal = (id: string) => el(id) as HTMLDialogElement;
export const reason = (e: unknown) => (e instanceof Error ? e.message : "Unable to update takeoff.");
export const amount = (value: number, unit: string) => numberText(value) + " " + unit;
export type Choice = { name: string; scale?: Scale; known?: number; referenceLabel?: string };

export function askScale(
  zone: string | undefined,
  unit: Unit,
  apply: (choice: Choice) => void,
  cancel: () => void,
) {
  const d = modal("scaleDialog"),
    preset = select("sPreset"),
    known = field("sKnown");
  el("sTitle").textContent = zone === undefined ? "Set page scale" : "Set viewport scale";
  el("sNameRow").hidden = zone === undefined;
  field("sName").value = zone ?? "";
  if (preset.options.length === 1)
    for (const [name, options] of presets) {
      const group = document.createElement("optgroup");
      group.label = name;
      for (const [label, ratio] of options) group.append(new Option(label, String(ratio)));
      preset.append(group);
    }
  preset.value = "";
  known.value = "";
  select("sUnit").value = unit;
  el("sError").textContent = "";
  const update = () => {
    el("sKnownRow").hidden = known.disabled = !!preset.value;
    el("sError").textContent = "";
    btn("sApply").textContent = preset.value ? "Use scale" : "Pick reference";
    el("sHint").textContent = preset.value
      ? "Use only on full-size drawings. Check a known dimension after applying."
      : "Enter the actual length, then pick both ends of that dimension inside the selected region. Use widely spaced points.";
  };
  preset.onchange = update;
  update();
  const stop = () => {
    d.close();
    cancel();
  };
  d.oncancel = (e) => {
    e.preventDefault();
    stop();
  };
  btn("sCancel").onclick = stop;
  el("sForm").onsubmit = (e) => {
    e.preventDefault();
    const name = field("sName").value.trim();
    const distance = known.valueAsNumber,
      u = select("sUnit").value as Unit | "mm" | "in";
    if (zone !== undefined && !name) {
      el("sError").textContent = "Name the viewport.";
      return;
    }
    if (!preset.value && !(distance > 0)) {
      el("sError").textContent = "Enter a positive known distance.";
      return;
    }
    d.close();
    apply(
      preset.value
        ? { name, scale: { name: preset.selectedOptions[0].text, ratio: Number(preset.value) } }
        : { name, known: distance * toMetres(u), referenceLabel: "Reference " + amount(distance, u) },
    );
  };
  d.showModal();
  (zone === undefined ? known : field("sName")).focus();
}

export function askCost(page: TakePage, item: Item, isNew: boolean, apply: (i: Item) => void) {
  const d = modal("costDialog"),
    depth = item.kind === "volume" || item.kind === "slope";
  el("cTitle").textContent = isNew ? "Finish " + item.kind : "Measurement properties";
  el("cDepthTitle").textContent = item.kind === "slope" ? "Vertical rise" : "Depth / thickness";
  el("cDepthRow").hidden = el("cDepthUnitRow").hidden = !depth;
  field("cName").value = item.name;
  field("cDepth").value = item.depth ? String(item.depth / toMetres(item.unit)) : "";
  select("cDepthUnit").value = select("cUnit").value = item.unit;
  field("cFormula").value = item.formula;
  field("cMaterial").value = item.material;
  field("cPrice").value = String(item.price);
  const reviewed = field("cReviewed");
  reviewed.checked = false;
  function preview() {
    el("cCheck").hidden = true;
    el("cError").textContent = el("cResult").textContent = el("cVars").textContent = "";
    try {
      const formula = field("cFormula").value.trim();
      field("cMaterial").disabled = !formula;
      const next = {
        ...item,
        name: field("cName").value.trim(),
        unit: select("cUnit").value as Unit,
        formula,
        material: formula ? field("cMaterial").value.trim() : "",
        price: field("cPrice").valueAsNumber,
        depth: depth
          ? field("cDepth").valueAsNumber * toMetres(select("cDepthUnit").value as Unit | "in" | "mm")
          : 0,
      };
      const m = measure(page, next);
      el("cVars").textContent =
        "Use + − * / ( ) ceil and floor with " +
        Object.keys(m.vars).join(", ") +
        ". Base uses " +
        m.unit +
        ".";
      const row = priceRow("", 1, "", next, m);
      const warning = [
        row.warning,
        item.unit !== next.unit && (next.price > 0 || formula)
          ? "The units changed. Review the formula constants and unit price. They do not convert automatically."
          : "",
      ]
        .filter(Boolean)
        .join(" ");
      el("cCheck").hidden = !warning;
      el("cWarning").textContent = warning;
      el("cResult").textContent =
        amount(m.value, m.unit) +
        " → " +
        amount(row.quantity, row.unit) +
        " · " +
        money(row.cost) +
        "\n" +
        m.detail;
      return next;
    } catch (e) {
      el("cError").textContent = reason(e);
    }
  }
  btn("cCancel").onclick = () => d.close();
  el("cForm").oninput = (e) => {
    if (e.target !== reviewed) reviewed.checked = false;
    preview();
  };
  el("cForm").onsubmit = (e) => {
    e.preventDefault();
    const next = preview();
    if (!next) return;
    if (!el("cCheck").hidden && !reviewed.checked) {
      el("cError").textContent = "Check the estimate and confirm before applying.";
      return;
    }
    try {
      apply(next);
      d.close();
    } catch (error) {
      el("cError").textContent = reason(error);
    }
  };
  preview();
  d.showModal();
  (depth && isNew ? field("cDepth") : field("cName")).focus();
}
export function confirmScale(preview: string, accept: () => void) {
  const d = modal("tConfirm");
  el("tPreview").textContent = preview;
  btn("tNo").onclick = () => d.close();
  btn("tYes").onclick = () => {
    d.close();
    accept();
  };
  d.showModal();
  btn("tNo").focus();
}
