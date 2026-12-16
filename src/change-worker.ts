import { analyze } from "./analysis.js";
import type { Settings } from "./comparison-types.js";

export type RasterPair = {
  a: Uint8ClampedArray;
  b: Uint8ClampedArray;
  coverage: Uint8ClampedArray;
  width: number;
  height: number;
};
self.onmessage = ({ data }: MessageEvent<{ pair: RasterPair; settings: Settings }>) => {
  try {
    const { a, b, coverage, width, height } = data.pair;
    const result = analyze(a, b, coverage, width, height, data.settings);
    self.postMessage(result, { transfer: [result.pixels.buffer] });
  } catch {
    self.postMessage(null);
  }
};
