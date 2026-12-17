import { createInterface } from "node:readline/promises";
import { access } from "node:fs/promises";
import { join } from "node:path";
import { stdin, stdout } from "node:process";
import { createModelManager } from "./model-manager.mjs";

export async function configureAI(
  appRoot, source, { mode, file } = {}, manager = createModelManager({ appRoot }),
) {
  const bundled = join(source, "models", "Qwen3-1.7B-Q8_0.gguf");
  const offline = await access(bundled).then(
    () => true,
    () => false,
  );
  const ui = createInterface({ input: stdin, output: stdout });
  const ask = async (prompt) => {
    if (!stdin.isTTY) return "";
    return (await ui.question(prompt)).trim();
  };
  try {
    console.log(
      "\nAdd local AI summaries?\nCompare plans and addenda in plain English with links to the affected sheets. Qwen3 runs on this computer. Your plans stay on this device.",
    );
    for (;;) {
      const status = await manager.status();
      const reuse = status.source === "managed" || status.source === "bundled";
      if (status.source === "managed") {
        console.log("1  Install local AI now. Reuse the verified Qwen3-1.7B model already on this computer. No download is needed.");
      } else if (offline || status.source === "bundled") {
        console.log("1  Install local AI now using the Qwen3-1.7B model included in this offline package.");
      } else {
        console.log("1  Install local AI now. Download Qwen3-1.7B once from Hugging Face (1.83 GB). Internet is required for setup. After setup the model works offline.");
      }
      console.log("2  Use an existing model file. Choose a verified copy of the supported GGUF, including from USB.");
      console.log("3  Skip for now. Keep drawing review, comparison, takeoffs and the standard change report. Add local AI later in Settings.");
      console.log(
        "Model staging needs " +
          status.requiredBytes.toLocaleString() +
          " bytes. Free on the model drive: " +
          status.availableBytes.toLocaleString() +
          " bytes.",
      );
      const answer = mode
        ? { skip: "3", file: "2", bundled: "1", download: "1" }[mode]
        : await ask("Choose 1, 2 or 3 [3]: ");
      if (answer === "" || answer === "3") {
        await manager.disable();
        console.log("Setup finished. Standard drawing review is available.");
        return;
      }
      if (answer !== "1" && answer !== "2") continue;
      const abort = new AbortController();
      const cancel = () => abort.abort();
      ui.on("SIGINT", cancel);
      let previous = -1;
      const options = {
        signal: abort.signal,
        onProgress({ received, total }) {
          const percent = Math.floor((100 * received) / total);
          if (percent !== previous)
            console.log(
              percent + "% · " + received.toLocaleString() + " of " + total.toLocaleString() + " bytes",
            );
          previous = percent;
        },
      };
      try {
        console.log("Verifying model. Press Ctrl+C to cancel.");
        if (mode === "bundled" && !offline)
          throw Error("Choose the Full Offline package to install its bundled model.");
        if (answer === "2" && file) await manager.select(file, options);
        else if (answer === "2") await manager.choose(options);
        else if (reuse) await manager.reuse(options);
        else if (offline) await manager.select(bundled, options);
        else await manager.download(options);
        if (!(await manager.status()).ready) throw Error("Model verification did not complete.");
        await manager.resolveModel();
        console.log("Local AI is ready for offline use.");
        return;
      } catch (error) {
        console.log(error instanceof Error ? error.message : "Model setup was interrupted.");
        if (mode) throw error;
        console.log("Choose 1 to retry, 2 to choose a file, or 3 to continue without AI.");
      } finally {
        ui.off("SIGINT", cancel);
      }
    }
  } finally {
    ui.close();
  }
}
