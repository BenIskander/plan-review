import { fileURLToPath } from "node:url";
import { verifyWindowsPackage } from "../install.mjs";

try {
  const appRoot = fileURLToPath(new URL("../", import.meta.url));
  await verifyWindowsPackage(appRoot);
  const { serveWindows } = await import("../serve.mjs");
  await serveWindows({ open: true, port: Number(process.env.PORT || 48737) });
} catch (error) {
  console.error(error instanceof Error ? error.message : "Check the complete Windows package.");
  process.exitCode = 1;
}
