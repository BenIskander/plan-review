import type { Analysis, Region, Settings } from "./comparison-types.js";

const addedInk = 1,
  removedInk = 2,
  evidence = 3,
  horizontal = 4,
  group = 8,
  visited = 16;
const limit = 200;

// Flatten RGBA onto white paper using the same brightness weights as Changes.
function ink(data: Uint8ClampedArray, i: number) {
  const intensity = (54 * data[i] + 183 * data[i + 1] + 19 * data[i + 2]) / 256;
  return (255 - intensity) * (data[i + 3] / 255);
}

// A single scratch queue bounds the traversal even for a full-page scan.
// Mark on enqueue so no coordinate can be queued twice per pass.
function flood(mask: Uint8Array, queue: Int32Array, origin: number, width: number, bit: number) {
  queue[0] = origin;
  mask[origin] |= visited;
  let count = 1;
  for (let head = 0; head < count; head++) {
    const p = queue[head],
      x = p % width;
    const left = x === 0 ? 0 : -1,
      right = x === width - 1 ? 0 : 1;
    const firstRow = p < width ? p : p - width;
    for (let row = firstRow; row <= p + width && row < mask.length; row += width) {
      for (let q = row + left; q <= row + right; q++) {
        if (mask[q] & bit && !(mask[q] & visited)) {
          mask[q] |= visited;
          queue[count++] = q;
        }
      }
    }
  }
  return count;
}

// Group nearby strokes for review by dilating a separate bit of the mask.
// The surrounding paper contributes neither pixels nor area to the findings.
function dilate(mask: Uint8Array, coverage: Uint8ClampedArray, width: number, height: number) {
  const radius = Math.max(1, Math.min(6, Math.round(Math.min(width, height) / 300)));
  function sweep(start: number, step: number, count: number, source: number, target: number) {
    let remaining = 0;
    for (let n = 0, p = start; n < count; n++, p += step) {
      if (coverage[p] !== 255) {
        remaining = 0;
        continue;
      }
      if (mask[p] & source) remaining = radius + 1;
      if (remaining > 0) {
        mask[p] |= target;
        remaining--;
      }
    }
  }
  for (let y = 0; y < height; y++) {
    sweep(y * width, 1, width, evidence, horizontal);
    sweep((y + 1) * width - 1, -1, width, evidence, horizontal);
  }
  for (let x = 0; x < width; x++) {
    sweep(x, width, height, horizontal, group);
    sweep(x + (height - 1) * width, -width, height, horizontal, group);
  }
}

function findings(
  mask: Uint8Array,
  coverage: Uint8ClampedArray,
  width: number,
  height: number,
  minPixels: number,
) {
  const queue = new Int32Array(mask.length);
  if (minPixels > 1) {
    for (let i = 0; i < mask.length; i++) {
      if (!(mask[i] & evidence) || mask[i] & visited) continue;
      const count = flood(mask, queue, i, width, evidence);
      if (count < minPixels) {
        for (let j = 0; j < count; j++) mask[queue[j]] = 0;
      }
    }
    for (let i = 0; i < mask.length; i++) mask[i] &= evidence;
  }
  dilate(mask, coverage, width, height);
  const regions: Region[] = [];
  let added = 0,
    removed = 0,
    truncated = false,
    weakest = 0;
  const size = (r: Region) => r.added + r.removed;
  for (let i = 0; i < mask.length; i++) {
    if (!(mask[i] & evidence) || mask[i] & visited) continue;
    const count = flood(mask, queue, i, width, group);
    let x = width,
      y = height,
      right = 0,
      bottom = 0,
      plus = 0,
      minus = 0;
    for (let j = 0; j < count; j++) {
      const p = queue[j];
      if (!(mask[p] & evidence)) continue;
      const u = p % width,
        v = Math.floor(p / width);
      x = Math.min(x, u);
      y = Math.min(y, v);
      right = Math.max(right, u);
      bottom = Math.max(bottom, v);
      if (mask[p] & addedInk) plus++;
      else minus++;
    }
    added += plus;
    removed += minus;
    // Keep the largest candidates without materializing all scan speckles.
    // Counts above include retained evidence even when its box is omitted.
    if (regions.length === limit) {
      truncated = true;
      if (plus + minus <= size(regions[weakest])) continue;
    }
    const r: Region = {
      x,
      y,
      w: right - x + 1,
      h: bottom - y + 1,
      added: plus,
      removed: minus,
      kind: plus && minus ? "Modified" : plus ? "Added" : "Removed",
    };
    if (regions.length < limit) {
      regions.push(r);
      if (size(r) < size(regions[weakest])) weakest = regions.length - 1;
    } else {
      regions[weakest] = r;
      for (let k = 0; k < limit; k++) if (size(regions[k]) < size(regions[weakest])) weakest = k;
    }
  }
  regions.sort((a, b) => a.y - b.y || a.x - b.x);
  return { regions, added, removed, truncated };
}

export function analyze(
  a: Uint8ClampedArray,
  b: Uint8ClampedArray,
  coverage: Uint8ClampedArray,
  width: number,
  height: number,
  settings: Settings,
): Analysis {
  const length = width * height;
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    length !== coverage.length ||
    a.length !== 4 * length ||
    a.length !== b.length
  )
    throw Error("Inconsistent drawing raster sizes.");
  const { opacity, threshold, minPixels } = settings;
  if (!(
    opacity >= 0 &&
    opacity <= 1 &&
    threshold >= 0 &&
    threshold <= 255 &&
    Number.isInteger(minPixels) &&
    minPixels >= 1 &&
    minPixels <= 500
  ))
    throw Error("Invalid comparison settings.");
  const mask = new Uint8Array(length);
  for (let p = 0, i = 0; p < length; p++, i += 4) {
    if (coverage[p] !== 255) continue;
    const delta = ink(b, i) - ink(a, i);
    if (Math.abs(delta) > threshold) mask[p] = delta > 0 ? addedInk : removedInk;
  }
  const result = findings(mask, coverage, width, height, minPixels);
  const pixels = new Uint8ClampedArray(a.length);
  const first = settings.original ? 1 : 0,
    second = settings.incoming ? opacity : 0;
  for (let p = 0, i = 0; p < length; p++, i += 4) {
    pixels[i + 3] = 255;
    if (coverage[p] !== 255) {
      const stripe = ((p % width) + Math.floor(p / width)) % 14 < 2;
      pixels[i] = stripe ? 180 : 220;
      pixels[i + 1] = stripe ? 193 : 227;
      pixels[i + 2] = stripe ? 207 : 235;
      continue;
    }
    const old = ink(a, i),
      next = ink(b, i);
    // Retained differences use red or blue ink on top of shared gray.
    // Visibility changes the display only. A suppressed stroke stays neutral.
    const type = mask[p] & evidence;
    const common = type
      ? Math.min(old, next) * Math.max(first, second)
      : Math.max(old * first, next * second);
    const paper = 255 - common * 0.64;
    const amount = Math.abs(old - next) / 255;
    const red = type === removedInk ? amount * first : 0,
      blue = type === addedInk ? amount * second : 0;
    pixels[i] = paper - 39 * red - 255 * blue;
    pixels[i + 1] = paper - 219 * red - 161 * blue;
    pixels[i + 2] = paper - 207 * red - 33 * blue;
  }
  return { pixels, ...result };
}

export function drawClouds(ctx: CanvasRenderingContext2D, regions: Region[]): void {
  ctx.save();
  ctx.strokeStyle = "#bf1832";
  ctx.lineWidth = 2;
  ctx.lineJoin = "round";
  // Clockwise edges, control points on the outside of the rectangle.
  function edge(x: number, y: number, dx: number, dy: number) {
    const count = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 16));
    const u = dx / count,
      v = dy / count;
    for (let i = 0; i < count; i++) {
      ctx.quadraticCurveTo(
        x + (i + 0.5) * u + 0.58 * v,
        y + (i + 0.5) * v - 0.58 * u,
        x + (i + 1) * u,
        y + (i + 1) * v,
      );
    }
  }
  for (const region of regions) {
    const x = Math.max(6, region.x - 7),
      y = Math.max(6, region.y - 7);
    const w = Math.max(1, Math.min(ctx.canvas.width - 6, region.x + region.w + 7) - x);
    const h = Math.max(1, Math.min(ctx.canvas.height - 6, region.y + region.h + 7) - y);
    ctx.beginPath();
    ctx.moveTo(x, y);
    edge(x, y, w, 0);
    edge(x + w, y, 0, h);
    edge(x + w, y + h, -w, 0);
    edge(x, y + h, 0, -h);
    ctx.closePath();
    ctx.stroke();
  }
  ctx.restore();
}
