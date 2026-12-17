import { drawClouds } from "./analysis.js";
import type { RasterPair } from "./change-worker.js";
import type { Settings, Analysis, ComparisonPage } from "./comparison-types.js";
import { corners, frameFor } from "./geometry.js";
import { raster, aligned, type Sheet } from "./pdf.js";
import { reportCSV, reportPDF } from "./reports.js";
import { selectedBase, revision } from "./review.js";
import type { Tab } from "./session.js";
import { btn, el } from "./viewer.js";

const dialog = el("comparison") as HTMLDialogElement;
const viewport = el("compareViewport"),
  paper = el("comparePaper"),
  message = el("compareMessage");
const sheet = el("comparisonSheet") as HTMLSelectElement;
const input = (id: string) => el(id) as HTMLInputElement;
const settings = (): Settings => ({
  original: input("layerOld").checked,
  incoming: input("layerNew").checked,
  opacity: input("opacity").valueAsNumber / 100,
  threshold: input("threshold").valueAsNumber,
  minPixels: input("minPixels").valueAsNumber,
  clouds: input("clouds").checked,
});

export function describeComparison(tab: Tab, index: number, batch: boolean) {
  const r = tab.result.list[index],
    d = tab.decisions.get(index),
    pair = selectedBase(r, d);
  const base = pair === null ? undefined : tab.original[pair],
    next = tab.incoming[index];
  const fit = tab.alignments.get(index);
  const manual = !!d?.pair && d.pair !== "none";
  const check = fit
    ? "Point 3 error " + fit.error.toFixed(3) + " pt / " + fit.tolerance + " pt tolerance"
    : "Page boxes only · Verify alignment";
  const page: ComparisonPage = {
    id: d?.id || r.id || "Unlabeled",
    incomingPage: index + 1,
    originalPage: base?.page ?? null,
    status: "",
    alignment: base ? check : "No pair",
    width: 0,
    height: 0,
    regions: [],
    added: 0,
    removed: 0,
    truncated: false,
  };
  const original = pair === null ? undefined : tab.result.base[pair];
  const rev = revision(d?.rev || r.rev),
    id = d?.id || r.id;
  const corrected = id !== r.id || rev !== r.rev;
  const change = corrected
    ? " · Detected " + (r.id || "?") + " rev " + (r.rev || "?") + " → " + id + " rev " + (rev || "?")
    : "";
  const held = d?.action === "Hold" || d?.action === "Verify with issuer";
  const duplicate =
    r.status === "DUPLICATE" ||
    (id &&
      tab.result.list.some(
        (row, j) => j !== index && (tab.decisions.get(j)?.id || row.id).toUpperCase() === id.toUpperCase(),
      ));
  const newer =
    original?.rev &&
    /^\d+$/.test(rev) &&
    (rev.length > original.rev.length || (rev.length === original.rev.length && rev > original.rev));
  let skip = "";
  let geometryMismatch = false;
  if (!base) skip = "Pair with an original in Review";
  else if (batch && held) skip = d!.action;
  else if (batch && duplicate) skip = "Duplicate sheet";
  else if (batch && corrected && (!manual || d?.action !== "Reviewed"))
    skip = "Verify correction and select a manual pair";
  else if (
    batch &&
    (!newer ||
      !id ||
      original?.id !== id ||
      original.status !== "BASE" ||
      tab.result.issues.length ||
      (!manual && r.status !== "CANDIDATE_REVISION"))
  )
    skip = "Verify identity and revision";
  else if (!fit && !aligned(base, next)) {
    geometryMismatch = true;
    skip = "Different page geometry · Align before comparing";
  }
  const source = manual ? "Manual pair" : corrected ? "Verify pair" : "Label match";
  const warning = tab.result.issues.length ? "Verify base/register · " : "";
  const review = (held ? d!.action + " · " : "") + source + " · " + r.status;
  page.status = (skip ? "Skipped · " + skip : warning + review) + change;
  if (skip) page.alignment = "Unchecked";
  return {
    page,
    base,
    next,
    fit,
    skip,
    identityChecked: !!base && (!skip || geometryMismatch),
  };
}
type Description = ReturnType<typeof describeComparison>;
function bytes(c: HTMLCanvasElement) {
  return c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
}
async function pairRaster(
  base: Sheet,
  next: Sheet,
  fit: Description["fit"],
  signal: AbortSignal,
): Promise<RasterPair> {
  const frame = frameFor(base, next, fit?.transform ?? { a: 1, b: 0, x: 0, y: 0 }, 0);
  const scale = Math.min(2600 / Math.max(frame.w, frame.h), Math.sqrt(2400000 / (frame.w * frame.h)));
  const area = {
    angle: 0,
    x: 0,
    y: 0,
    scale,
    w: frame.w * scale,
    h: frame.h * scale,
  };
  const first = await raster(base, area, signal, frame.original);
  const second = await raster(next, area, signal, frame.incoming);
  const { width, height } = first;
  const mask = document.createElement("canvas");
  mask.width = width;
  mask.height = height;
  const ctx = mask.getContext("2d")!;
  for (const [s, m] of [
    [base, frame.original],
    [next, frame.incoming],
  ] as const) {
    ctx.beginPath();
    for (const p of corners(s, m)) ctx.lineTo(p.x * scale, p.y * scale);
    ctx.closePath();
    ctx.clip();
  }
  ctx.fillRect(0, 0, width, height);
  const rgba = bytes(mask),
    coverage = new Uint8ClampedArray(width * height);
  for (let i = 0; i < coverage.length; i++) coverage[i] = rgba[4 * i + 3] === 255 ? 255 : 0;
  return { a: bytes(first), b: bytes(second), coverage, width, height };
}

async function analyzePair(pair: RasterPair, config: Settings, signal: AbortSignal) {
  signal.throwIfAborted();
  const worker = new Worker(new URL("./change-worker.js", import.meta.url), {
    type: "module",
  });
  let cancel: () => void = () => {};
  try {
    return await new Promise<Analysis>((resolve, reject) => {
      cancel = () => reject(signal.reason);
      signal.addEventListener("abort", cancel, { once: true });
      worker.onerror = () => reject(Error());
      worker.onmessage = ({ data }) => (data ? resolve(data) : reject(Error()));
      worker.postMessage({ pair, settings: config });
    });
  } finally {
    worker.terminate();
    signal.removeEventListener("abort", cancel);
  }
}
function paint(pair: RasterPair, result: Analysis, clouds: boolean) {
  const canvas = document.createElement("canvas");
  canvas.width = pair.width;
  canvas.height = pair.height;
  const ctx = canvas.getContext("2d")!;
  ctx.putImageData(new ImageData(result.pixels, pair.width, pair.height), 0, 0);
  if (clouds) drawClouds(ctx, result.regions);
  return canvas;
}
async function png(canvas: HTMLCanvasElement) {
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(Error())), "image/png"),
  );
  return new Uint8Array(await blob.arrayBuffer());
}
function evidence(page: ComparisonPage, pair: RasterPair, r: Analysis): ComparisonPage {
  return {
    ...page,
    width: pair.width,
    height: pair.height,
    added: r.added,
    removed: r.removed,
    regions: r.regions,
    truncated: r.truncated,
  };
}

// The sheet register and addendum brief share the same eligibility, pixels and filters.
export async function summaryRaster(
  description: Description,
  config: Settings,
  signal: AbortSignal,
  includeOverlay = false,
) {
  const { page, base, next, fit, skip } = description;
  if (!base || skip) return { page };
  const pair = await pairRaster(base, next, fit, signal);
  const result = await analyzePair(pair, config, signal);
  signal.throwIfAborted();
  return {
    page: evidence(page, pair, result),
    overlay: includeOverlay ? paint(pair, result, true) : undefined,
  };
}

export function openComparison(tab: Tab, initial: number, align: (index: number) => void, all = false) {
  let current: { pair: RasterPair; result: Analysis; page: ComparisonPage } | undefined;
  let cache: { index: number; pair: RasterPair } | undefined;
  let job: AbortController | undefined,
    exporting = false,
    delay = 0;
  let actual = false,
    pending = false;
  const hidden = () =>
    !input("layerOld").checked && (!input("layerNew").checked || input("opacity").valueAsNumber === 0);
  const reportStatus = el("reportStatus");
  const downloads = el("compareDownloads"),
    regions = el("regions"),
    heading = el("resultsHeading");
  const fieldset = el("settings") as HTMLFieldSetElement;
  const resetLinks = () => {
    for (const a of downloads.querySelectorAll("a")) URL.revokeObjectURL(a.href);
    downloads.replaceChildren();
    downloads.hidden = true;
  };
  function offer(blob: Blob, name: string) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.textContent = "Download " + name;
    downloads.append(a);
    downloads.hidden = false;
  }
  const buttons = () => {
    const blocked = exporting || pending || (!current && !input("batch").checked) || hidden();
    btn("changesCSV").disabled = btn("changesPDF").disabled = blocked;
    btn("compareZoom").disabled = btn("compareFit").disabled = !current;
  };
  function zoom(toPixels: boolean, u = 0.5, v = 0.5) {
    actual = toPixels;
    paper.classList.toggle("actual", actual);
    viewport.scrollLeft = u * paper.scrollWidth - viewport.clientWidth / 2;
    viewport.scrollTop = v * paper.scrollHeight - viewport.clientHeight / 2;
  }
  function showRegions(page: ComparisonPage) {
    const count = page.regions.length;
    heading.textContent =
      count +
      (page.truncated ? "+" : "") +
      " regions · " +
      page.added +
      " added / " +
      page.removed +
      " removed pixels";
    page.regions.forEach((r, i) => {
      const b = document.createElement("button");
      b.dataset.kind = r.kind;
      b.textContent = i + 1 + " · " + r.kind + "   +" + r.added + " / −" + r.removed;
      b.onclick = () => {
        for (const other of regions.querySelectorAll("button"))
          other.setAttribute("aria-pressed", String(b === other));
        zoom(true, (r.x + r.w / 2) / page.width, (r.y + r.h / 2) / page.height);
      };
      regions.append(b);
    });
  }
  function refresh(wait = 0) {
    if (exporting) return;
    clearTimeout(delay);
    job?.abort();
    resetLinks();
    current = undefined;
    regions.replaceChildren();
    heading.textContent = "";
    const center =
      actual && paper.firstChild
        ? [
            (viewport.scrollLeft + viewport.clientWidth / 2) / paper.scrollWidth,
            (viewport.scrollTop + viewport.clientHeight / 2) / paper.scrollHeight,
          ]
        : [0.5, 0.5];
    pending = false;
    reportStatus.textContent = "";
    const index = sheet.selectedIndex;
    if (cache?.index !== index || hidden()) paper.replaceChildren();
    buttons();
    const { page, base, next, fit, skip } = describeComparison(tab, index, false);
    btn("compareAlign").disabled = !base;
    const config = settings();
    for (const key of ["opacity", "threshold", "minPixels"])
      el(key + "Value").textContent =
        input(key).value + (key === "opacity" ? "%" : key === "minPixels" ? " px" : "");
    if (hidden()) {
      message.textContent = "Show at least one layer.";
      return;
    }
    if (!base || skip) {
      message.textContent = page.status;
      return;
    }
    job = new AbortController();
    const signal = job.signal;
    pending = true;
    buttons();
    message.textContent = "Comparing visible coverage…";
    delay = window.setTimeout(async () => {
      try {
        const pair = cache?.index === index ? cache.pair : await pairRaster(base, next, fit, signal);
        signal.throwIfAborted();
        cache = { index, pair };
        const result = await analyzePair(pair, config, signal);
        signal.throwIfAborted();
        current = { pair, result, page: evidence(page, pair, result) };
        paper.replaceChildren(paint(pair, result, config.clouds));
        showRegions(current.page);
        message.textContent =
          "Original p. " +
          page.originalPage +
          " · " +
          page.status.replace("CANDIDATE_REVISION", "Candidate revision") +
          " · " +
          page.alignment +
          " · Review visually";
        zoom(actual, center[0], center[1]);
      } catch {
        if (!signal.aborted) {
          paper.replaceChildren();
          message.textContent = "Unable to compare these pages. Check the files and retry.";
        }
      } finally {
        if (!signal.aborted) {
          pending = false;
          buttons();
        }
      }
    }, wait);
  }
  async function generate(pdf: boolean) {
    if (exporting || pending || hidden()) return;
    clearTimeout(delay);
    job?.abort();
    resetLinks();
    job = new AbortController();
    const signal = job.signal;
    const config = settings(),
      batch = input("batch").checked;
    const indices = batch ? tab.incoming.map((_, i) => i) : [sheet.selectedIndex];
    exporting = sheet.disabled = fieldset.disabled = input("batch").disabled = true;
    btn("compareAlign").disabled = true;
    btn("cancelExport").hidden = false;
    buttons();
    let skipped = 0,
      bytesHeld = 0;
    const pages: ComparisonPage[] = [];
    try {
      for (const i of indices) {
        signal.throwIfAborted();
        const { page, base, next, fit, skip } = describeComparison(tab, i, batch);
        reportStatus.textContent = "Preparing " + (pages.length + 1) + " / " + indices.length;
        if (skip || !base) {
          pages.push(page);
          skipped++;
          continue;
        }
        const cached = current?.page.incomingPage === i + 1 ? current : undefined;
        const pair = cached?.pair ?? (await pairRaster(base, next, fit, signal));
        const result = cached?.result ?? (await analyzePair(pair, config, signal));
        const entry = evidence(page, pair, result);
        if (pdf) {
          entry.image = await png(paint(pair, result, config.clouds));
          bytesHeld += entry.image.byteLength;
          if (bytesHeld > 96 * 1024 * 1024) throw new RangeError();
        }
        pages.push(entry);
      }
      signal.throwIfAborted();
      const file = pdf
        ? await reportPDF(pages, config, signal)
        : new Blob([reportCSV(pages, config)], {
            type: "text/csv;charset=utf-8",
          });
      signal.throwIfAborted();
      offer(file, "plan-comparison." + (pdf ? "pdf" : "csv"));
      downloads.prepend(
        document.createTextNode(pages.length - skipped + " compared · " + skipped + " skipped · "),
      );
      reportStatus.textContent = "";
    } catch (error) {
      if (dialog.open && !signal.aborted)
        reportStatus.textContent =
          error instanceof RangeError
            ? "PDF too large. Export individual sheets or use CSV."
            : "Report failed. No partial report was saved.";
    } finally {
      if (dialog.open && job?.signal === signal && dialog.onclose === cleanup) {
        exporting = sheet.disabled = fieldset.disabled = input("batch").disabled = false;
        btn("compareAlign").disabled = !describeComparison(tab, sheet.selectedIndex, false).base;
        btn("cancelExport").hidden = true;
        buttons();
      }
    }
  }
  sheet.replaceChildren(
    ...tab.result.list.map(
      (r, i) =>
        new Option(
          "Incoming p. " + (i + 1) + " · " + (tab.decisions.get(i)?.id || r.id || "Unlabeled"),
          String(i),
        ),
    ),
  );
  sheet.selectedIndex = initial;
  sheet.disabled = fieldset.disabled = input("batch").disabled = false;
  input("batch").checked = all;
  btn("cancelExport").hidden = true;
  sheet.onchange = () => {
    cache = undefined;
    actual = false;
    refresh();
  };
  fieldset.oninput = () => refresh(110);
  input("batch").onchange = () => {
    resetLinks();
    reportStatus.textContent = "";
    buttons();
  };
  btn("compareReset").onclick = () => {
    for (const i of fieldset.querySelectorAll("input")) {
      i.value = i.defaultValue;
      i.checked = i.defaultChecked;
    }
    refresh();
  };
  btn("compareFit").onclick = () => zoom(false);
  btn("compareZoom").onclick = () => zoom(true);
  btn("compareAlign").onclick = () => {
    const i = sheet.selectedIndex;
    dialog.close();
    align(i);
  };
  btn("changesCSV").onclick = () => generate(false);
  btn("changesPDF").onclick = () => generate(true);
  btn("cancelExport").onclick = () => {
    job?.abort();
    reportStatus.textContent = "Report cancelled.";
  };
  btn("compareClose").onclick = () => dialog.close();
  function cleanup() {
    job?.abort();
    clearTimeout(delay);
    resetLinks();
    current = cache = undefined;
    paper.replaceChildren();
    regions.replaceChildren();
    sheet.replaceChildren();
    message.textContent = heading.textContent = "";
    for (const b of dialog.querySelectorAll("button")) b.onclick = null;
    sheet.onchange = fieldset.oninput = input("batch").onchange = dialog.onclose = null;
  }
  dialog.onclose = cleanup;
  dialog.showModal();
  btn("compareReset").click();
}
