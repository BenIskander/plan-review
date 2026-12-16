import { expect, test } from "@playwright/test";

const ready = (p) => expect(p.locator("#stage")).toHaveAttribute("data-ready", "true");
const theme = (p, value) => expect(p.locator("html")).toHaveAttribute("data-theme", value);

test.beforeEach(async ({ page: p }) => {
  await p.goto("./");
  await ready(p);
});

// Sample normal sized text on solid surfaces. Check actual computed styles,
// including the inherited background behind transparent labels and icons.
async function contrast(p, selectors) {
  const rows = await p.locator(selectors).evaluateAll((elements) => {
    function luminance(value) {
      const [r, g, b] = value
        .match(/\d+/g)
        .slice(0, 3)
        .map((n) => {
          const v = Number(n) / 255;
          return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
        });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }
    return elements.map((el) => {
      let surface = el;
      while (getComputedStyle(surface).backgroundColor === "rgba(0, 0, 0, 0)")
        surface = surface.parentElement;
      const ink = luminance(getComputedStyle(el).color);
      const background = luminance(getComputedStyle(surface).backgroundColor);
      return {
        label: el.id || el.textContent.trim().slice(0, 24),
        ratio: (Math.max(ink, background) + 0.05) / (Math.min(ink, background) + 0.05),
      };
    });
  });
  expect(rows.length).toBeGreaterThan(5);
  expect(rows.filter((r) => r.ratio < 4.5)).toEqual([]);
}

test("Workspace · named tools, keyboard focus, dialog order and light and dark contrast", async ({
  page: p,
}) => {
  const settings = p.locator("#wsOpen"),
    props = p.locator("#wsPropsToggle");
  await expect(settings).toHaveAccessibleName(/workspace/i);
  await expect(props).toHaveAccessibleName(/properties/i);
  await expect(p.locator("#wsPins")).toHaveAccessibleName(/pinned/i);
  for (const tool of await p.locator("#wsPins button, #wsOpen, #wsPropsToggle").all()) {
    await expect(tool).toHaveAccessibleName(/\S/);
    await expect(tool).toHaveAttribute("title", /\S/);
    await expect(tool.locator('svg[aria-hidden="true"] path')).toHaveAttribute("d", /\S/);
  }
  await props.click();
  await ready(p);
  for (const mode of ["light", "dark"]) {
    await settings.focus();
    await p.keyboard.press("Enter");
    const dialog = p.getByRole("dialog", { name: "Workspace" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("combobox", { name: "Theme" }).selectOption(mode);
    await theme(p, mode);
    await expect(dialog.getByRole("status")).toContainText("browser");
    await contrast(p, "#wsHeading, #wsLaunch button:enabled, #wsTheme, #wsDensity, #wsReset, #wsSaved");
    const fields = dialog.locator("button:enabled,select:enabled,input:enabled");
    const expected = await fields.count();
    await p.focus("#wsDone");
    for (let i = 1; i < expected; i++) {
      await p.keyboard.press("Tab");
      const button = fields.nth(i);
      await expect(button).toBeFocused();
      await expect(button).toHaveAccessibleName(/\S/);
      expect(
        await button.evaluate(
          (el) => el.matches(":focus-visible") && parseFloat(getComputedStyle(el).outlineWidth) >= 2,
        ),
      ).toBe(true);
    }
    await p.keyboard.press("Escape");
    await expect(settings).toBeFocused();
    await expect(dialog).toBeHidden();
    await contrast(
      p,
      "#wsNumber,#wsMeta dt,#wsMeta dd,#wsScale,#wsMarkup,#wsAdvice,#open,.row[aria-current=true] .pageNum,.modes [aria-pressed=true]",
    );
    await p.click("#projects");
    await contrast(
      p,
      "#projectDialog h2,#projectDialog p,#projectDialog label,#projectName,#saveProject,#recent",
    );
    await p.keyboard.press("Escape");
  }
});

test.describe("Workspace on touch displays", () => {
  test.use({ hasTouch: true, deviceScaleFactor: 2, viewport: { width: 1024, height: 768 } });
  test("System appearance follows OS changes while drawing ink, legend and hit areas stay stable", async ({
    page: p,
  }) => {
    await p.emulateMedia({ colorScheme: "light" });
    await p.tap("#wsOpen");
    await p.selectOption("#wsTheme", "system");
    await p.tap("#wsDone");
    await theme(p, "light");
    const canvas = p.locator("#paper canvas");
    const drawing = await canvas.boundingBox();
    const raster = await canvas.evaluate((c) => [c.width, c.height]);
    expect(raster[0] / drawing.width).toBeCloseTo(2, 2);
    expect(raster[0] * raster[1]).toBeLessThan(4010000);
    const legend = () =>
      p
        .locator("#legend i")
        .evaluateAll((items) => items.map((i) => getComputedStyle(i).backgroundColor));
    const swatches = await legend();
    expect(new Set(swatches).size).toBe(3);
    // Exclude the outer shadow blended against the application background.
    const pixels = () =>
      p.screenshot({
        clip: {
          x: drawing.x + 4,
          y: drawing.y + 4,
          width: drawing.width - 8,
          height: drawing.height - 8,
        },
      });
    const light = await pixels();
    await p.emulateMedia({ colorScheme: "dark" });
    await theme(p, "dark");
    expect(await legend()).toEqual(swatches);
    expect(await canvas.boundingBox()).toEqual(drawing);
    expect((await pixels()).equals(light)).toBe(true);
    await p.emulateMedia({ forcedColors: "active" });
    expect((await pixels()).equals(light)).toBe(true);
    await p.emulateMedia({ forcedColors: "none", colorScheme: "light" });
    await theme(p, "light");
    await p.tap("#wsOpen");
    await p.selectOption("#wsTheme", "dark");
    await p.tap("#wsDone");
    await p.reload();
    await ready(p);
    await theme(p, "dark");
    const icon = p.locator('#wsPins button[data-command="symbols"]');
    await expect(icon).toHaveAccessibleName(/visual search/i);
    await expect(icon.locator("svg")).toBeVisible();
    await icon.tap();
    await expect(p.locator("#symCanvas")).toHaveAttribute("data-ready", "true");
    await p.tap("#symClose");
    await p.tap("#focus");
    await ready(p);
    const paper = p.locator("#paper"),
      before = await paper.boundingBox();
    expect(before.width).toBeGreaterThan(drawing.width);
    const area = await p.locator("#stage").boundingBox();
    const x = area.x + area.width / 2,
      y = area.y + area.height / 2;
    const session = await p.context().newCDPSession(p);
    const touch = (type, points) =>
      session.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: points.map((dx, id) => ({ x: x + dx, y, id })),
      });
    await touch("touchStart", [-65, 65]);
    await touch("touchMove", [-110, 110]);
    await touch("touchEnd", []);
    await ready(p);
    const pinched = await paper.boundingBox();
    expect(pinched.width).toBeGreaterThan(before.width * 1.5);
    await touch("touchStart", [0]);
    await touch("touchMove", [-82]);
    await touch("touchEnd", []);
    await session.detach();
    await ready(p);
    expect((await paper.boundingBox()).x).toBeLessThan(pinched.x - 60);
    await expect(p.locator("#workspaceMenu")).toBeHidden();
  });

  test("Recovery, toolbar and panel keyboard targets remain reachable at narrow breakpoints", async ({
    page: p,
  }) => {
    await p.tap("#open");
    await p.setInputFiles("#newFile", "tests/fixtures/symbols-a.pdf");
    await p.tap("#load");
    await expect(p.locator("#importer")).toBeHidden();
    await ready(p);
    await p.tap("#projects");
    await p.fill("#projectName", "Alder Court · field copy");
    await p.tap("#saveProject");
    await expect(p.locator("#storageStatus")).toContainText("Project saved");
    await p.keyboard.press("Escape");
    await p.tap("#wsOpen");
    await p.getByRole("combobox", { name: "Pinned tool 4" }).selectOption("wsPropsToggle");
    await p.tap("#wsDone");
    await expect(p.locator("#wsSavedStatus")).toHaveAccessibleName(/saved/i);
    for (const width of [1301, 1201, 1081, 981, 941, 851, 761, 651, 601, 511, 390, 376, 375, 320]) {
      await p.setViewportSize({ width, height: 774 });
      await p.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
      );
      const missing = await p.evaluate(() => {
        const issues = [];
        if (document.body.scrollWidth > innerWidth) issues.push("page overflow");
        for (const b of document.querySelectorAll("header button, .tools button,footer button")) {
          const bounds = b.getBoundingClientRect();
          if (!bounds.width) continue;
          if (
            bounds.left < 0 ||
            bounds.right > innerWidth ||
            bounds.width < 24 ||
            bounds.height < 24 ||
            !b.contains(
              document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2),
            )
          )
            issues.push(b.id || b.textContent.trim());
        }
        return issues;
      });
      expect(missing, "Controls at " + width + "px").toEqual([]);
    }
    // Font metrics differ across systems. Exercise a wider header before touching it.
    await p.addStyleTag({
      content:
        "header button {font-family:Verdana,sans-serif; font-size:14px!important;letter-spacing:1px}",
    });
    for (const width of [1301, 1081, 981, 761, 320]) {
      await p.setViewportSize({ width, height: 774 });
      await p.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
      );
      const blocked = await p.locator("header button").evaluateAll((buttons) =>
        buttons
          .filter((b) => {
            const r = b.getBoundingClientRect();
            return (
              r.width &&
              (r.left < 0 ||
                r.right > innerWidth ||
                !b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)))
            );
          })
          .map((b) => b.id || b.dataset.command),
      );
      expect(blocked, "Wider header on " + width + "px").toEqual([]);
    }
    await expect(p.locator("#open")).toHaveAccessibleName("Open PDFs");
    await expect(p.locator("#example")).toHaveAccessibleName("Example");
    expect(await p.evaluate(() => document.body.scrollWidth)).toBe(320);
    await expect(p.locator("#full")).toBeInViewport({ ratio: 1 });
    await p.tap("#wsSavedStatus");
    await expect(p.locator("#projectName")).toHaveValue("Alder Court · field copy");
    await p.keyboard.press("Escape");
    await p.tap("#wsPropsToggle");
    await expect(p.locator("#wsHide")).toBeFocused();
    await p.keyboard.press("Shift+Tab");
    const exposed = () =>
      p.evaluate(() => {
        const active = document.activeElement,
          b = active.getBoundingClientRect();
        return (
          active !== document.body &&
          active.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2))
        );
      });
    expect(await exposed()).toBe(true);
    await p.keyboard.press("Escape");
    await expect(p.locator("#wsProps")).toBeHidden();
    await p.tap("#drawer");
    await p.focus("#takeoff");
    await p.keyboard.press("Tab");
    expect(await exposed()).toBe(true);
    await p.keyboard.press("Escape");
    await expect(p.locator("#index")).toBeHidden();
    await p.tap("#rotate");
    await ready(p);
    const rotated = await p.locator("#paper").boundingBox();
    expect(rotated.height).toBeGreaterThan(rotated.width);
  });
});
