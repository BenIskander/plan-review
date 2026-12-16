import type Tesseract from "tesseract.js";

const path = (name: string) => new URL("./vendor/ocr/" + name, import.meta.url).href;

// One request per worker. Never forward library diagnostics or image data.
self.onmessage = async ({ data }: MessageEvent<{ image: Blob; dpi: number }>) => {
  const fail = () => self.postMessage(null);
  try {
    const lib: typeof Tesseract = (await import(path("tesseract.esm.min.js"))).default;
    const worker = await lib.createWorker("eng", 1, {
      workerPath: path("worker.min.js"),
      workerBlobURL: false,
      corePath: path("core.js"),
      langPath: path("").slice(0, -1),
      cacheMethod: "none",
      errorHandler: fail,
    });
    try {
      await worker.setParameters({
        tessedit_pageseg_mode: lib.PSM.SPARSE_TEXT,
        user_defined_dpi: String(data.dpi),
      });
      const result = await worker.recognize(data.image);
      self.postMessage(result.data.text.trim());
    } finally {
      await worker.terminate();
    }
  } catch {
    fail();
  }
};
