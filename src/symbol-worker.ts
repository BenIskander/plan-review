import { match } from "./symbol-match.js";
import type { Ink, MatchSettings } from "./symbol-types.js";

type Request = { needle: Ink; page: Ink; settings: MatchSettings };
self.onmessage = ({ data }: MessageEvent<Request>) => {
  try {
    self.postMessage({ matches: match(data.needle, data.page, data.settings) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : "Cannot compare this symbol." });
  }
};
