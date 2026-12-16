// Ink removed from white paper is red. New ink is blue. Common ink stays gray.
self.onmessage = (event: MessageEvent<[ArrayBuffer, ArrayBuffer, number]>) => {
  const a = new Uint8ClampedArray(event.data[0]),
    b = new Uint8ClampedArray(event.data[1]);
  for (let i = 0; i < a.length; i += 4) {
    const old = (a[i] * 54 + a[i + 1] * 183 + a[i + 2] * 19) / 256;
    const next = (b[i] * 54 + b[i + 1] * 183 + b[i + 2] * 19) / 256;
    const delta = next - old;
    const magnitude = Math.abs(delta);
    if (magnitude <= 12) {
      const gray = 255 - (255 - (old + next) / 2) * 0.64;
      a[i] = a[i + 1] = a[i + 2] = gray;
    } else {
      const t = Math.min(1, magnitude / 160);
      const paper = Math.max(old, next);
      a[i] = paper * (1 - t) + (delta > 0 ? 216 : 0) * t;
      a[i + 1] = paper * (1 - t) + (delta > 0 ? 36 : 94) * t;
      a[i + 2] = paper * (1 - t) + (delta > 0 ? 48 : 222) * t;
    }
    a[i + 3] = 255;
  }
  self.postMessage({ pixels: a.buffer, id: event.data[2] }, { transfer: [a.buffer] });
};
export {};
