import { copyFile, mkdir, readFile, stat, symlink, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve, join } from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { pathToFileURL } from "node:url";
import fs from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { mock } from "node:test";
import { test, expect } from "@playwright/test";
import { install } from "../install.mjs";

const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const read = (path) => readFile(path, "utf8");
const meta = (version) => '<meta name="application-version" content="' + version + '">';
const required = [
  "index.html",
  "serve.mjs",
  "Start.cmd",
  "install.mjs",
  "Install.cmd",
  "LICENSE",
  "THIRD-PARTY.md",
  "OFFLINE.md",
  "FIELD-GUIDE.md",
];
async function fixture(root, version = "1.0.0") {
  await mkdir(root, { recursive: true });
  for (const name of required)
    await writeFile(
      join(root, name),
      name === "index.html" ? meta(version) : "Fictional installer fixture · " + name,
    );
  await writeFile(join(root, "team-assets.json"), JSON.stringify(required));
  return root;
}
async function changedPackage(from, to, version) {
  await mkdir(to, { recursive: true });
  const files = JSON.parse(await read(join(from, "team-assets.json")));
  for (const name of [...files, "team-assets.json"]) {
    const at = join(to, name);
    await mkdir(resolve(at, ".."), { recursive: true });
    await copyFile(join(from, name), at);
  }
  const index = join(to, "index.html");
  const html = await read(index);
  await writeFile(
    index,
    html.replace(
      /(<meta\s+name="application-version"\s+content=")[^"]+/,
      (_, prefix) => prefix + version,
    ),
  );
}
const state = (directory) => read(join(directory, "plan-review-install.json")).then(JSON.parse);

test("Install · complete package, same-version verification and upgrade preserve existing files", async () => {
  const info = test.info();
  const source = await fixture(info.outputPath("package"));
  const directory = info.outputPath("installation with spaces");
  await writeFile(join(source, "private-export.csv"), "Synthetic private export");
  const a = await install({ source, directory });
  expect(a.version).toBe("1.0.0");
  expect(a.reused).toBe(false);
  const original = await readFile(join(a.app, "index.html"));
  const modified = (await stat(join(a.app, "index.html"))).mtimeMs;
  const launcher = await readFile(a.launcher);
  await writeFile(join(directory, "personal-notes.txt"), "Keep");
  await writeFile(join(a.app, "private-export.csv"), "Keep version notes");
  const b = await install({ source, directory });
  expect(b.reused).toBe(true);
  expect((await stat(join(a.app, "index.html"))).mtimeMs).toBe(modified);
  expect(await readFile(join(b.app, "index.html"))).toEqual(original);
  const next = await fixture(info.outputPath("updated package"), "1.0.1");
  const c = await install({ source: next, directory });
  expect(c.version).toBe("1.0.1");
  expect(await readFile(a.launcher)).toEqual(launcher);
  expect(await readFile(join(a.app, "index.html"))).toEqual(original);
  expect(await read(join(a.app, "private-export.csv"))).toBe("Keep version notes");
  expect(await read(join(directory, "personal-notes.txt"))).toBe("Keep");
  expect((await state(directory)).current).toBe("1.0.1");
  const files = JSON.parse(await read(join(c.app, "team-assets.json")));
  expect(files).toEqual(required);
  await expect(read(join(c.app, "private-export.csv"))).rejects.toMatchObject({ code: "ENOENT" });
});

test("Install · reject incomplete inputs, overlapping roots and unrelated target contents", async () => {
  const info = test.info();
  const source = await fixture(info.outputPath("package"));
  const directory = info.outputPath("existing work");
  await mkdir(directory);
  await writeFile(join(directory, "do-not-change.txt"), "Synthetic user's notes");
  await expect(install({ source, directory })).rejects.toThrow(/already contains/);
  expect(await read(join(directory, "do-not-change.txt"))).toBe("Synthetic user's notes");
  await expect(install({ source, directory: join(source, "installed") })).rejects.toThrow(
    /separate dedicated/,
  );
  await expect(install({ source, directory: resolve(source, "..") })).rejects.toThrow(
    /separate dedicated/,
  );
  const manifest = join(source, "team-assets.json");
  for (const values of [
    [...required, "../outside.txt"],
    [...required, "Index.html"],
    [...required, "missing.pdf"],
    required.filter((x) => x !== "LICENSE"),
  ]) {
    await writeFile(manifest, JSON.stringify(values));
    await expect(install({ source, directory: info.outputPath("rejected") })).rejects.toThrow();
  }
  await writeFile(manifest, JSON.stringify(required));
  await writeFile(join(source, "index.html"), meta("../outside"));
  await expect(install({ source, directory: info.outputPath("bad version") })).rejects.toThrow(/version/);
  await expect(read(info.outputPath("bad version", "plan-review-install.json"))).rejects.toMatchObject({
    code: "ENOENT",
  });
});

test("Install · preserve modified launchers, altered version files and unrecognized state", async () => {
  const info = test.info();
  const source = await fixture(info.outputPath("package"));
  const directory = info.outputPath("installed");
  const a = await install({ source, directory });
  const original = await read(a.launcher);
  await writeFile(a.launcher, original + "\nCustom local work\n");
  await expect(install({ source, directory })).rejects.toThrow(/launcher was changed/);
  expect(await read(a.launcher)).toContain("Custom local work");
  expect((await state(directory)).current).toBe("1.0.0");
  await writeFile(a.launcher, original);
  await writeFile(join(a.app, "index.html"), "Custom drawing tool");
  await expect(install({ source, directory })).rejects.toThrow(/files differ/);
  expect(await read(join(a.app, "index.html"))).toBe("Custom drawing tool");
  const recorded = await state(directory);
  const pointer = join(directory, "plan-review-install.json");
  const custom = JSON.stringify({ ...recorded, privateNote: "Keep" });
  await writeFile(pointer, custom);
  await expect(install({ source, directory })).rejects.toThrow(/not recognized/);
  expect(await read(pointer)).toBe(custom);
});

test("Install · directory links cannot redirect a package or installation", async () => {
  const info = test.info();
  const source = await fixture(info.outputPath("package"));
  const target = info.outputPath("target");
  await mkdir(target);
  await writeFile(join(target, "private.txt"), "Preserve");
  const type = process.platform === "win32" ? "junction" : "dir";
  const link = info.outputPath("target-link");
  await symlink(target, link, type);
  await expect(install({ source, directory: link })).rejects.toThrow(/links or junctions/);
  const nested = join(source, "linked");
  await symlink(target, nested, type);
  await writeFile(join(source, "team-assets.json"), JSON.stringify([...required, "linked/private.txt"]));
  await expect(install({ source, directory: info.outputPath("installed") })).rejects.toThrow(
    /links or junctions/,
  );
  expect(await read(join(target, "private.txt"))).toBe("Preserve");
});

test("Install · a changed manifest cannot activate an incomplete version", async () => {
  const info = test.info();
  const source = await fixture(info.outputPath("initial package"));
  const directory = info.outputPath("installed");
  const previous = await install({ source, directory });
  const pointer = await readFile(join(directory, "plan-review-install.json"));
  const previousFiles = new Map();
  for (const name of [...required, "team-assets.json"])
    previousFiles.set(name, hash(await readFile(join(previous.app, name))));
  await writeFile(join(directory, "personal-notes.txt"), "Preserve");
  const updated = await fixture(info.outputPath("updated package"), "2.0.0");
  const manifest = join(updated, "team-assets.json");
  const originalRead = fs.readFile;
  let changed = false;
  mock.method(fs, "readFile", async (path, ...args) => {
    const value = await originalRead(path, ...args);
    if (typeof path === "string" && resolve(path) === manifest && !changed) {
      changed = true;
      await fs.writeFile(join(updated, "added.js"), "Synthetic additional dependency");
      await fs.writeFile(manifest, JSON.stringify([...required, "added.js"]));
    }
    return value;
  });
  syncBuiltinESMExports();
  try {
    await expect(install({ source: updated, directory })).rejects.toThrow(/changed while copying/);
  } finally {
    mock.restoreAll();
    syncBuiltinESMExports();
  }
  expect(changed).toBe(true);
  expect(await readFile(join(directory, "plan-review-install.json"))).toEqual(pointer);
  expect(await read(join(directory, "personal-notes.txt"))).toBe("Preserve");
  for (const [name, digest] of previousFiles)
    expect(hash(await readFile(join(previous.app, name)))).toBe(digest);
  await expect(read(join(directory, "versions", "2.0.0", "index.html"))).rejects.toMatchObject({
    code: "ENOENT",
  });
});

async function start(directory, port = 0) {
  const preload = join(directory, "launcher-check.mjs");
  // Accept the Windows handoff without opening the user's desktop browser.
  await writeFile(
    preload,
    [
      'import {mock} from "node:test";',
      'import {syncBuiltinESMExports} from "node:module";',
      'import child from "node:child_process";',
      'mock.method(child,"spawn",(name,args)=>{if(name!=="explorer.exe" || !/^http:\\/\\/127\\.0\\.0\\.1:\\d+\\/$/.test(args[0]))throw Error("Unexpected handoff");return {unref(){}}});',
      "syncBuiltinESMExports();",
    ].join("\n"),
  );
  const windows = process.platform === "win32";
  const child = spawn(
    windows ? process.execPath : "/bin/sh",
    windows
      ? ["--import", pathToFileURL(preload).href, join(directory, "start-plan-review.mjs")]
      : [join(directory, "start-plan-review.sh")],
    { env: { ...process.env, PORT: String(port) }, stdio: ["ignore", "pipe", "pipe"] },
  );
  const output = [];
  child.stderr.on("data", (data) => output.push(data.toString()));
  let text = "";
  const url = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      child.kill();
      reject(Error("Installed launcher did not start. " + output.join("")));
    }, 15000);
    child.once("error", (e) => {
      clearTimeout(timeout);
      reject(e);
    });
    child.once("exit", (code) => {
      clearTimeout(timeout);
      reject(Error("Installed launcher exited " + code + " " + output.join("")));
    });
    child.stdout.on("data", (data) => {
      text += data.toString();
      const address = text.match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0];
      if (address) {
        clearTimeout(timeout);
        resolve(address);
      }
    });
  });
  return {
    url,
    stop: async () => {
      child.kill();
      await once(child, "exit");
    },
  };
}

test("Install · launch the actual viewer and recover the same field project after an upgrade", async ({
  page,
}, info) => {
  const directory = info.outputPath("installed viewer");
  const first = await install({ source: resolve("dist"), directory });
  const sourceHashes = new Map();
  for (const name of JSON.parse(await read(join(first.app, "team-assets.json"))))
    sourceHashes.set(name, hash(await readFile(join(first.app, name))));
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.name));
  let host = await start(directory);
  try {
    const ready = () => expect(page.locator("#stage")).toHaveAttribute("data-ready", "true");
    await page.goto(host.url);
    await ready();
    await expect(page.locator("#sheet")).toHaveText("A-101");
    await page.click("#bookmark");
    await page.click("#projects");
    await page.fill("#projectName", "Installer field recovery");
    await page.click("#saveProject");
    await expect(page.locator("#storageStatus")).toContainText("Project saved");
    await page.keyboard.press("Escape");
    const oldOrigin = host.url;
    await host.stop();
    host = undefined;
    const next = info.outputPath("next complete release");
    // Same verified application bytes with only a synthetic next-version label.
    await changedPackage(first.app, next, "9.9.9");
    const upgraded = await install({ source: next, directory });
    expect(upgraded.version).toBe("9.9.9");
    host = await start(directory, Number(new URL(oldOrigin).port));
    expect(host.url).toBe(oldOrigin);
    await page.goto(host.url);
    await ready();
    await page.click("#projects");
    await page.locator("#recent button").first().click();
    await expect(page.locator("#projectDialog")).toBeHidden();
    await expect(page.locator("#sheet")).toHaveText("A-101");
    await ready();
    await expect(page.locator("#bookmark")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#projects")).toHaveAttribute("title", /Installer field recovery/);
    for (const [name, value] of sourceHashes)
      expect(hash(await readFile(join(first.app, name)))).toBe(value);
    const source = await import(pathToFileURL(join(upgraded.app, "serve.mjs")));
    expect(typeof source.serve).toBe("function");
    expect(errors).toEqual([]);
  } finally {
    await host?.stop();
  }
});
