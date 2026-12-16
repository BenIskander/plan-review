import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";

const kinds = [
  "line",
  "arrow",
  "polyline",
  "polygon",
  "rectangle",
  "ellipse",
  "cloud",
  "pen",
  "highlight",
  "text",
  "callout",
  "cloudCallout",
  "note",
  "stamp",
  "image",
  "dimension",
];
const special = "RFI 72 <A&B> Côte · 水 \u0000";
const problems = new WeakMap();
test.beforeEach(async ({ page, baseURL }) => {
  const errors = [];
  problems.set(page, errors);
  page.on("pageerror", (e) => errors.push(e.name));
  page.on("request", (r) => {
    if (
      /^https?:/.test(r.url()) &&
      (!r.url().startsWith(baseURL) || r.method() !== "GET" || r.url().includes("drawing-private"))
    )
      errors.push("unexpected request");
  });
  await page.goto("./");
  await expect(page.locator("#stage")).toHaveAttribute("data-ready", "true");
});
test.afterEach(({ page }) => {
  expect(problems.get(page)).toEqual([]);
});

// Use another PDF parser to check original crop boxes, annotation payloads
// and image object counts. Include references hidden in old object streams.
function inspect(encoded) {
  const script = `import sys,json,io,base64
from pypdf import PdfReader
from pypdf.generic import IndirectObject
out=[]
for blob in json.load(sys.stdin):
 data=base64.b64decode(blob)
 doc=PdfReader(io.BytesIO(data))
 pages=[]
 for p in doc.pages:
  annots=[r.get_object() for r in p.get("/Annots",[])]
  marks=[s for s in annots if s.get("/Name")=="/PlanReview"]
  foreign=[s.get("/Contents") for s in annots if s.get("/Name")!="/PlanReview"]
  for stamp in marks:
   assert stamp["/Subtype"]=="/Stamp"
   assert stamp["/AP"]["/N"]["/Resources"]["/XObject"]["/Ink"]["/Subtype"]=="/Image"
  images=sum(1 for r in p["/Resources"].get("/XObject",{}).values() if r.get_object().get("/Subtype")=="/Image")
  pages.append(dict(rotation=p.rotation,unit=p.user_unit,crop=list(p.cropbox),foreign=foreign,
      records=[json.loads(s["/PRData"].get_data())["mark"]["kind"] for s in marks],
      flags=[s["/F"] for s in marks],images=images))
 # Search every live xref entry, including objects no longer in the page tree.
 ids=set(doc.xref.get(0,{}))|set(doc.xref_objStm)
 records=[]
 for i in ids:
  if not i: continue
  obj=doc.get_object(IndirectObject(i,0,doc))
  if hasattr(obj,"get") and obj.get("/Type")=="/PlanReviewMark1":
   records.append(json.loads(obj.get_data())["mark"]["text"])
 assert b"HIDDEN-415" not in data and b"drawing-private" not in data
 out.append(dict(pages=pages,records=records))
print(json.dumps(out))`;
  return JSON.parse(
    execFileSync("python", ["-B", "-c", script], { input: JSON.stringify(encoded), encoding: "utf8" }),
  );
}

test("Markup PDF · all tools, independent reopening, hidden layers and editable → revised → flattened", async ({
  page,
}) => {
  const result = await page.evaluate(
    async ({ kinds, special }) => {
      const { PDFDocument, PDFName, PDFHexString } = await import("./vendor/pages.js");
      const { openDocument, raster } = await import("./pdf.js");
      const { importMarked, exportMarked } = await import("./mark-pdf.js");
      const { defaultStyle, newPage } = await import("./mark-types.js");
      const { renderMark } = await import("./mark-render.js");
      const tasks = [];
      const signal = new AbortController().signal;
      const file = (bytes) => new File([bytes], "drawing-private.pdf", { type: "application/pdf" });
      const hash = async (f) =>
        Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", await f.arrayBuffer())));
      const encode = async (blob) =>
        (
          await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          })
        ).split(",")[1];
      const open = async (f) => openDocument(await f.arrayBuffer(), tasks, () => {}, "mark-qa");
      try {
        const doc = await PDFDocument.create();
        const drawing = doc.addPage([900, 700]);
        drawing.setCropBox(30, 45, 800, 600);
        drawing.node.set(
          PDFName.of("Annots"),
          doc.context.obj([
            doc.context.register(
              doc.context.obj({
                Type: "Annot",
                Subtype: "Text",
                Rect: [33, 49, 42, 58],
                Contents: PDFHexString.fromText("Retain field comment"),
                F: 4,
              }),
            ),
          ]),
        );
        const original = file(await doc.save());
        const before = await hash(original);
        const sheets = await open(original);
        const tile = document.createElement("canvas");
        tile.width = tile.height = 12;
        const ctx = tile.getContext("2d");
        ctx.fillStyle = "#018453";
        ctx.fillRect(0, 0, 12, 12);
        const data = newPage();
        data.layers.push({ id: "hold", name: "HIDDEN-415", visible: false, locked: false });
        const marks = kinds.map((kind, i) => {
          const baseX = 200 * (i % 4) + 30,
            baseY = Math.floor(i / 4) * 150 + 34;
          const p = (x, y) => ({ x: x + baseX, y: y + baseY });
          const points =
            kind === "cloudCallout"
              ? [p(0, 0), p(60, 72), p(82, 4), p(135, 51)]
              : kind === "callout"
                ? [p(0, 66), p(38, 0), p(140, 51)]
                : ["polygon", "polyline", "pen", "highlight"].includes(kind)
                  ? [p(0, 0), p(40, 67), p(130, 10)]
                  : [p(0, 0), p(130, 70)];
          return {
            id: "m" + i,
            kind,
            points,
            text: kind === "dimension" ? "" : kind === "text" ? special : "A-101",
            style: {
              ...defaultStyle(),
              fontSize: 15,
              weight: kind === "highlight" ? 18 : 3,
              opacity: kind === "highlight" ? 0.35 : 1,
            },
            layer: "review",
            locked: kind === "stamp",
            image: kind === "image" ? tile.toDataURL() : undefined,
            created: 101,
            updated: 102,
            angle: i % 2 === 0 ? 8 : -7,
          };
        });
        const dimension = renderMark({
          ...marks.at(-1),
          points: [
            { x: 10, y: 10 },
            { x: 13, y: 14 },
          ],
        }).textContent;
        data.marks = [...marks, { ...marks[9], id: "internal", layer: "hold", text: "HIDDEN-415" }];
        sheets[0].marks = data;
        const first = file(await exportMarked(original, sheets, true, signal));
        const firstHash = await hash(first);
        const imported = await importMarked(await first.arrayBuffer());
        const recovered = imported.pages.get(1);
        const roundTrip = [recovered, { layers: [data.layers[0]], marks }];
        const clean = await open(file(imported.data));
        clean[0].marks = {
          ...recovered,
          marks: recovered.marks.map((m) => (m.kind === "text" ? { ...m, text: "Revised RFI 72" } : m)),
        };
        const edited = file(await exportMarked(first, clean, true, signal));
        const updated = await importMarked(await edited.arrayBuffer());
        const revised = await open(file(updated.data));
        revised[0].marks = updated.pages.get(1);
        const flat = file(await exportMarked(edited, revised, false, signal));
        const importedFlat = await importMarked(await flat.arrayBuffer());
        // Confirm ink in each expected grid cell in both modes. The third-party
        // note stays near the margin outside the per-cell sampling rectangles.
        const sampled = async (f) => {
          const [sheet] = await open(f);
          const canvas = await raster(sheet, { angle: 0, x: 0, y: 0, w: 800, h: 600, scale: 1 }, signal);
          const ctx = canvas.getContext("2d");
          return kinds.map((_, i) => {
            const pix = ctx.getImageData(200 * (i % 4) + 25, Math.floor(i / 4) * 150 + 25, 150, 100).data;
            let ink = 0;
            for (let j = 0; j < pix.length; j += 4) if (Math.min(...pix.subarray(j, j + 3)) < 238) ink++;
            return ink;
          });
        };
        const counts = await Promise.all([sampled(first), sampled(flat), sampled(file(updated.data))]);
        return {
          dimension,
          roundTrip,
          flatCount: importedFlat.pages.size,
          counts,
          before,
          after: await hash(original),
          firstHash,
          afterEdit: await hash(first),
          files: await Promise.all([first, edited, flat, file(updated.data)].map(encode)),
        };
      } finally {
        for (const t of tasks) await t.destroy();
      }
    },
    { kinds, special },
  );
  expect(result.before).toEqual(result.after);
  expect(result.firstHash).toEqual(result.afterEdit);
  expect(result.dimension).toContain("5.00 pt (paper)");
  expect(result.roundTrip[0]).toEqual(result.roundTrip[1]);
  expect(result.flatCount).toBe(0);
  for (const [i, kind] of kinds.entries()) {
    expect(result.counts[0][i], kind + " editable").toBeGreaterThan(30);
    expect(result.counts[1][i], kind + " flattened").toBeGreaterThan(30);
    expect(result.counts[2][i], kind + " base").toBe(0);
  }
  const [a, b, c, d] = inspect(result.files);
  for (const f of [a, b, c, d]) {
    expect(f.pages).toHaveLength(1);
    expect(f.pages[0].crop).toEqual([30, 45, 830, 645]);
    expect(f.pages[0].foreign).toEqual(["Retain field comment"]);
  }
  expect(a.records).toContain(special);
  expect(b.records).not.toContain(special);
  expect(b.records).toContain("Revised RFI 72");
  for (const f of [a, b]) {
    expect(f.records).toHaveLength(kinds.length);
    expect(f.pages[0].records).toEqual(kinds);
    expect(f.pages[0].flags).toEqual(kinds.map((k) => (k === "stamp" ? 644 : 4)));
  }
  expect(c.pages[0].images).toBe(kinds.length);
  expect(d.pages[0].images).toBe(0);
  for (const f of [c, d]) {
    expect(f.records).toHaveLength(0);
    expect(f.pages[0].records).toEqual([]);
  }
});

// Independent expected locations in the upright crop. Colored quadrants catch
// flipped or mirrored images even if the annotation rectangle is correct.
test("Markup PDF · asymmetric image placement on rotated crops and scaled PDF user units", async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const { PDFDocument, PDFName, degrees } = await import("./vendor/pages.js");
    const { openDocument, raster } = await import("./pdf.js");
    const { defaultStyle, newPage } = await import("./mark-types.js");
    const { exportMarked, importMarked } = await import("./mark-pdf.js");
    const task = [];
    const signal = new AbortController().signal;
    const open = (data) => openDocument(data, task, () => {}, "markup");
    try {
      const source = await PDFDocument.create();
      for (const unit of [1, 2])
        for (const rotation of [0, 90, 180, 270]) {
          const page = source.addPage([550, 520]);
          page.setCropBox(
            17,
            31,
            (rotation % 180 ? 300 : 400) / unit,
            (rotation % 180 ? 400 : 300) / unit,
          );
          page.setRotation(degrees(rotation));
          page.node.set(PDFName.of("UserUnit"), source.context.obj(unit));
        }
      const original = new File([await source.save()], "drawing-private.pdf", {
        type: "application/pdf",
      });
      const sheets = await open(await original.arrayBuffer());
      const tile = document.createElement("canvas");
      tile.width = 120;
      tile.height = 80;
      const ctx = tile.getContext("2d");
      ["#ff0000", "#00ff00", "#0000ff", "#000000"].forEach((c, i) => {
        ctx.fillStyle = c;
        ctx.fillRect((i % 2) * 60, Math.floor(i / 2) * 40, 60, 40);
      });
      const mark = {
        kind: "image",
        style: defaultStyle(),
        id: "equipment",
        layer: "review",
        locked: false,
        created: 1,
        updated: 2,
        text: "",
        angle: 0,
        image: tile.toDataURL(),
        points: [
          { x: 51, y: 33 },
          { x: 171, y: 113 },
        ],
      };
      for (const s of sheets) s.marks = { ...newPage(), marks: [mark] };
      const checks = [];
      for (const editable of [true, false]) {
        const out = await exportMarked(original, sheets, editable, signal);
        const { pages } = await importMarked(await out.arrayBuffer());
        const rendered = await open(await out.arrayBuffer());
        for (const s of rendered) {
          const c = await raster(s, { angle: 0, x: 0, y: 0, scale: 2, w: 800, h: 600 }, signal);
          const rgb = c.getContext("2d").getImageData(0, 0, 800, 600).data;
          const sample = (x, y) =>
            Array.from(rgb.slice((2 * y * 800 + 2 * x) * 4, (2 * y * 800 + 2 * x) * 4 + 3));
          let l = 800,
            t = 600,
            r = -1,
            b = -1;
          for (let y = 0; y < 600; y++)
            for (let x = 0; x < 800; x++) {
              const n = (y * 800 + x) * 4;
              if (Math.min(rgb[n], rgb[n + 1], rgb[n + 2]) > 120) continue;
              l = Math.min(l, x);
              t = Math.min(t, y);
              r = Math.max(r, x);
              b = Math.max(b, y);
            }
          checks.push({
            editable,
            angle: s.rotation,
            w: s.width,
            h: s.height,
            points: pages.get(s.page)?.marks[0]?.points,
            box: [l, t, r, b],
            pixels: [sample(81, 53), sample(141, 53), sample(81, 93), sample(141, 93)],
          });
        }
      }
      return checks;
    } finally {
      for (const t of task) await t.destroy();
    }
  });
  expect(result).toHaveLength(16);
  for (const [i, r] of result.entries()) {
    expect([r.w, r.h, r.angle]).toEqual([400, 300, (i % 4) * 90]);
    expect(r.points).toEqual(
      r.editable
        ? [
            { x: 51, y: 33 },
            { x: 171, y: 113 },
          ]
        : undefined,
    );
    expect(r.pixels).toEqual([
      [255, 0, 0],
      [0, 255, 0],
      [0, 0, 255],
      [0, 0, 0],
    ]);
    for (const [k, v] of [102, 66, 341, 225].entries())
      expect(Math.abs(r.box[k] - v)).toBeLessThanOrEqual(1);
  }
});

test("Markup PDF · external edits, deletion, invalid input, cancellation and no ghost pixels", async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const { PDFDocument, PDFName, PDFHexString } = await import("./vendor/pages.js");
    const { openDocument, raster } = await import("./pdf.js");
    const { defaultStyle, newPage } = await import("./mark-types.js");
    const { importMarked, exportMarked } = await import("./mark-pdf.js");
    const tasks = [];
    const signal = new AbortController().signal;
    const open = (data) => openDocument(data, tasks, () => {}, "markup");
    const file = (bytes) => new File([bytes], "drawing-private.pdf", { type: "application/pdf" });
    try {
      const doc = await PDFDocument.create();
      doc.addPage([340, 200]);
      const original = file(await doc.save());
      const source = await open(await original.arrayBuffer());
      const mark = {
        kind: "stamp",
        style: defaultStyle(),
        id: "field",
        layer: "review",
        locked: false,
        created: 1,
        updated: 2,
        text: "KEEP CHECKING",
        angle: 11,
        points: [
          { x: 41, y: 23 },
          { x: 286, y: 106 },
        ],
      };
      source[0].marks = { ...newPage(), marks: [mark] };
      const published = file(await exportMarked(original, source, true, signal));
      const reloaded = await importMarked(await published.arrayBuffer());
      const pages = await open(reloaded.data);
      pages[0].marks = newPage();
      const deletions = [];
      for (const editable of [true, false]) {
        const removed = await exportMarked(published, pages, editable, signal);
        const [sheet] = await open(await removed.arrayBuffer());
        const c = await raster(sheet, { angle: 0, x: 0, y: 0, scale: 1, w: 340, h: 200 }, signal);
        const rgba = c.getContext("2d").getImageData(0, 0, 340, 200).data;
        deletions.push([
          rgba.every((x) => x === 255),
          (await importMarked(await removed.arrayBuffer())).pages.size,
          new TextDecoder().decode(await removed.arrayBuffer()).includes("/PlanReviewMark1"),
        ]);
      }
      const external = await PDFDocument.load(await published.arrayBuffer());
      const stamp = external.context.lookup(external.getPage(0).node.Annots().get(0));
      stamp.set(PDFName.of("Contents"), PDFHexString.fromText("Reply from trade partner"));
      const edited = await importMarked((await external.save()).buffer);
      const preserved = await PDFDocument.load(edited.data);
      const annotations = preserved.getPage(0).node.Annots();
      const reply =
        annotations &&
        preserved.context.lookup(annotations.get(0)).lookup(PDFName.of("Contents")).decodeText();
      const flat = await exportMarked(file(edited.data), await open(edited.data.slice(0)), false, signal);
      const flatDoc = await PDFDocument.load(await flat.arrayBuffer());
      const flatStamp = flatDoc.context.lookup(flatDoc.getPage(0).node.Annots().get(0));
      const restoredReply = flatStamp.lookup(PDFName.of("Contents")).decodeText();
      const staleData =
        flatStamp.has(PDFName.of("PRData")) ||
        new TextDecoder().decode(await flat.arrayBuffer()).includes("/PlanReviewMark1");
      const tiny = document.createElement("canvas");
      tiny.width = tiny.height = 2;
      const rejects = [];
      for (const invalid of [
        {
          points: [
            { x: NaN, y: 0 },
            { x: 2, y: 2 },
          ],
        },
        {
          points: [
            { x: 450, y: 40 },
            { x: 680, y: 105 },
          ],
        },
        { style: { ...defaultStyle(), opacity: 1.1 } },
        { kind: "image", image: "https://example.invalid/drawing-private.png" },
        { kind: "image", image: tiny.toDataURL().slice(0, 62) },
        { layer: "missing" },
        { points: [] },
      ]) {
        source[0].marks.marks = [{ ...mark, ...invalid }];
        try {
          await exportMarked(original, source, true, signal);
          rejects.push(false);
        } catch {
          rejects.push(true);
        }
      }
      source[0].marks.marks = [mark];
      let stopped = false;
      try {
        await exportMarked(original, source, false, AbortSignal.abort());
      } catch (e) {
        stopped = e.name === "AbortError";
      }
      return {
        deletions,
        externalCount: edited.pages.size,
        reply,
        restoredReply,
        staleData,
        rejects,
        stopped,
      };
    } finally {
      for (const t of tasks) await t.destroy();
    }
  });
  expect(result.deletions).toEqual([
    [true, 0, false],
    [true, 0, false],
  ]);
  expect(result.externalCount).toBe(0);
  expect(result.reply).toBe("Reply from trade partner");
  expect(result.restoredReply).toBe(result.reply);
  expect(result.staleData).toBe(false);
  expect(result.rejects).toEqual([true, true, true, true, true, true, true]);
  expect(result.stopped).toBe(true);
});

test("Markup PDF · native deletions and replacement appearances take precedence over saved edits", async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const { PDFDocument, PDFName, setFillingColor, rgb, rectangle, fill } =
      await import("./vendor/pages.js");
    const { openDocument, raster } = await import("./pdf.js");
    const { defaultStyle, newPage } = await import("./mark-types.js");
    const { importMarked, exportMarked } = await import("./mark-pdf.js");
    const signal = new AbortController().signal;
    const tasks = [];
    const file = (bytes) => new File([bytes], "drawing-private.pdf", { type: "application/pdf" });
    const open = (data) => openDocument(data, tasks, () => {}, "markup");
    try {
      const source = await PDFDocument.create();
      source.addPage([400, 400]);
      const original = file(await source.save());
      const sheets = await open(await original.arrayBuffer());
      const text = "Deleted note 823";
      sheets[0].marks = {
        ...newPage(),
        marks: [
          {
            id: "private823",
            kind: "stamp",
            layer: "review",
            text,
            style: defaultStyle(),
            points: [
              { x: 41, y: 23 },
              { x: 286, y: 106 },
            ],
            locked: false,
            angle: 0,
            created: 1,
            updated: 2,
          },
        ],
      };
      const editable = await exportMarked(original, sheets, true, signal);

      // A third-party editor unlinks an annotation. Its unreachable indirect
      // objects must not be reissued with a new marked or flattened PDF.
      const deleted = await PDFDocument.load(await editable.arrayBuffer());
      deleted.getPage(0).node.delete(PDFName.of("Annots"));
      const revised = file(await deleted.save());
      const cleared = await importMarked(await revised.arrayBuffer());
      const empty = await open(cleared.data);
      const retained = [];
      for (const mode of [false, true]) {
        const output = await exportMarked(revised, empty, mode, signal);
        const bytes = await output.arrayBuffer();
        const raw = new TextDecoder().decode(bytes);
        const doc = await PDFDocument.load(bytes);
        const images = doc.context
          .enumerateIndirectObjects()
          .filter(([, obj]) => obj.dict?.get(PDFName.of("Subtype")) === PDFName.of("Image"));
        retained.push([raw.includes(text), raw.includes("/PlanReviewMark1"), images.length]);
      }

      // A different application replaced only the visual appearance. The
      // original title, flags, bounds and IDs are deliberately left unchanged.
      const changed = await PDFDocument.load(await editable.arrayBuffer());
      const ctx = changed.context;
      const stamp = ctx.lookup(changed.getPage(0).node.Annots().get(0));
      const blue = ctx.formXObject([setFillingColor(rgb(0, 0, 1)), rectangle(0, 0, 1, 1), fill()], {
        BBox: [0, 0, 1, 1],
      });
      stamp.set(PDFName.of("AP"), ctx.obj({ N: ctx.register(blue) }));
      const changedFile = file(await changed.save());
      const native = await importMarked(await changedFile.arrayBuffer());
      const [sheet] = await open(native.data);
      const canvas = await raster(sheet, { angle: 0, x: 0, y: 0, scale: 1, w: 400, h: 400 }, signal);
      const color = Array.from(canvas.getContext("2d").getImageData(70, 50, 1, 1).data);
      return { retained, recovered: native.pages.size, color };
    } finally {
      for (const t of tasks) await t.destroy();
    }
  });
  expect.soft(result.retained).toEqual([
    [false, false, 0],
    [false, false, 0],
  ]);
  expect.soft(result.recovered).toBe(0);
  expect(result.color).toEqual([0, 0, 255, 255]);
});
