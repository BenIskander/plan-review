export type Settings = {
  original: boolean;
  incoming: boolean;
  opacity: number;
  threshold: number;
  minPixels: number;
  clouds: boolean;
};
export type Region = {
  x: number;
  y: number;
  w: number;
  h: number;
  added: number;
  removed: number;
  kind: "Added" | "Removed" | "Modified";
};
export type Analysis = {
  pixels: Uint8ClampedArray<ArrayBuffer>;
  regions: Region[];
  added: number;
  removed: number;
  truncated: boolean;
};
export type ComparisonPage = {
  id: string;
  originalPage: number | null;
  incomingPage: number;
  status: string;
  alignment: string;
  regions: Region[];
  added: number;
  removed: number;
  truncated: boolean;
  image?: Uint8Array<ArrayBuffer>;
  width: number;
  height: number;
};
