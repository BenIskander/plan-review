import { raster, type Sheet } from "./pdf.js";
import type { Ink, MatchSettings, Region, Match } from "./symbol-types.js";
import type { Target, Finding } from "./symbol-counts.js";

const tileSize = 2048;
const maxResults = 5000;
function tiles(size: number, overlap: number) {
  if (!Number.isSafeInteger(overlap) || overlap <= 0 || overlap >= tileSize)
    throw Error("Invalid visual search settings.");
  const offsets = [0];
  while (offsets[offsets.length - 1] + tileSize < size)
    offsets.push(offsets[offsets.length - 1] + tileSize - overlap);
  return offsets;
}
async function capture(sheet: Sheet, rect: Region, scale: number, signal: AbortSignal) {
  const { x, y, width, height } = rect;
  const canvas = await raster(sheet, { x, y, w: width, h: height, angle: 0, scale }, signal);
  try {
    signal.throwIfAborted();
    const bytes = canvas.getContext("2d")!.getImageData(0, 0, width, height).data;
    const pixels = new Uint8Array(width * height);
    for (let i = 0, j = 0; i < pixels.length; i++, j += 4)
      pixels[i] = 255 - ((77 * bytes[j] + 150 * bytes[j + 1] + 29 * bytes[j + 2] + 128) >> 8);
    return { pixels, width, height };
  } finally {
    canvas.width = canvas.height = 0;
  }
}
function scan(worker: Worker, needle: Ink, page: Ink, settings: MatchSettings, signal: AbortSignal) {
  return new Promise<Match[]>((resolve, reject) => {
    signal.throwIfAborted();
    const stop = () => reject(signal.reason);
    signal.addEventListener("abort", stop, { once: true });
    worker.onmessage = ({ data }) => {
      signal.removeEventListener("abort", stop);
      if (data.error || !Array.isArray(data.matches))
        reject(Error(data.error || "Invalid search result."));
      else resolve(data.matches);
    };
    worker.onmessageerror = worker.onerror = () => {
      signal.removeEventListener("abort", stop);
      reject(Error("Search worker unavailable. Reopen the application and retry."));
    };
    worker.postMessage({ needle, page, settings }, [page.pixels.buffer as ArrayBuffer]);
  });
}
// Adjacent tiles overlap by a full transformed diagonal. Only merge
// repeated detections at tile boundaries, keeping the higher scoring one.
function distinct(matches: Match[]) {
  const kept: Match[] = [];
  for (const m of matches.sort((a, b) => b.score - a.score)) {
    const same = kept.some(
      (k) =>
        Math.abs(k.x + k.width / 2 - m.x - m.width / 2) < 0.35 * Math.min(k.width, m.width) &&
        Math.abs(k.y + k.height / 2 - m.y - m.height / 2) < 0.35 * Math.min(k.height, m.height),
    );
    if (!same) kept.push(m);
    if (kept.length > maxResults)
      throw Error("Too many results. Increase similarity or narrow the search.");
  }
  return kept.sort((a, b) => a.y - b.y || a.x - b.x);
}

export async function searchSymbols(
  source: Target,
  region: Region,
  pages: Target[],
  settings: MatchSettings,
  signal: AbortSignal,
  progress: (page: number, total: number, hits: number) => void,
) {
  signal.throwIfAborted();
  if (
    !settings.scales.length ||
    settings.scales.length > 11 ||
    settings.scales.some((s) => !Number.isFinite(s) || s < 0.5 || s > 1.25)
  )
    throw Error("Invalid visual search settings.");
  const short = Math.min(region.width, region.height),
    long = Math.max(region.width, region.height);
  const resolution = Math.min(5, Math.max(52 / long, 12 / short));
  if (!(
    short > 0 &&
    long * resolution <= 124 &&
    short * resolution >= 10 &&
    region.x >= 0 &&
    region.y >= 0 &&
    region.x + region.width <= source.sheet.width + 1e-6 &&
    region.y + region.height <= source.sheet.height + 1e-6
  ))
    throw Error("Draw a compact box around the symbol. Avoid very thin or tiny samples.");
  const bounds = {
    x: Math.floor(region.x * resolution),
    y: Math.floor(region.y * resolution),
    width: Math.ceil((region.x + region.width) * resolution) - Math.floor(region.x * resolution),
    height: Math.ceil((region.y + region.height) * resolution) - Math.floor(region.y * resolution),
  };
  const needle = await capture(source.sheet, bounds, resolution, signal);
  const overlap = Math.ceil(Math.hypot(needle.width, needle.height) * Math.max(...settings.scales)) + 4;
  const results: Finding[] = [];
  let worker: Worker | undefined;
  try {
    for (const [i, target] of pages.entries()) {
      progress(i + 1, pages.length, results.length);
      const { sheet } = target;
      const w = Math.ceil(sheet.width * resolution),
        h = Math.ceil(sheet.height * resolution);
      if (!(w > 0 && h > 0 && w * h <= 96_000_000 && w <= 48_000 && h <= 48_000))
        throw Error(
          "Sample too small for this sheet size. Select a larger region or reduce the search scope.",
        );
      const hits: Match[] = [];
      for (const y of tiles(h, overlap))
        for (const x of tiles(w, overlap)) {
          signal.throwIfAborted();
          const tile = await capture(
            sheet,
            { x, y, width: Math.min(tileSize, w - x), height: Math.min(tileSize, h - y) },
            resolution,
            signal,
          );
          // Attach the first error handler in the same task as construction.
          worker ??= new Worker(new URL("./symbol-worker.js", import.meta.url), { type: "module" });
          const matches = await scan(worker, needle, tile, settings, signal);
          for (const m of matches) {
            const left = (m.x + x) / resolution,
              top = (m.y + y) / resolution;
            const width = Math.min(m.width / resolution, sheet.width - left),
              height = Math.min(m.height / resolution, sheet.height - top);
            if (!(
              left >= 0 &&
              top >= 0 &&
              width > 0 &&
              height > 0 &&
              m.score >= settings.threshold &&
              m.score <= 1
            ))
              throw Error("Invalid search geometry. Select another sample.");
            hits.push({ ...m, x: left, y: top, width, height });
          }
          if (hits.length > maxResults * 2) throw Error("Too many candidates. Increase similarity.");
        }
      for (const m of distinct(hits)) {
        if (results.length >= maxResults)
          throw Error("More than 5,000 matches. Increase similarity or narrow the search.");
        results.push({ ...target, ...m, id: String(results.length + 1), state: "pending" });
      }
    }
    return results;
  } finally {
    worker?.terminate();
  }
}
