import { chromium, expect, type Page } from "@playwright/test";
import { cpus, platform, totalmem } from "node:os";
import { readdirSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

// Keep the observer in this throwaway test page. Group actual WebGL calls by
// animation timeline tick, independently of the application's FPS estimate.
// Submitted drawing work is not a measure of GPU/presentation time.
type Sample = {
  shellMs?: number;
  resolvedGraphicsMs?: number;
  shifts: number;
  longTasks: number[];
  draws: number;
  frames: number[];
  allocated: Record<string, number>;
  deleted: Record<string, number>;
};
declare global {
  interface Window {
    __atlasLab: Sample;
  }
}
function observe() {
  const sample: Sample = {
    shifts: 0,
    longTasks: [],
    draws: 0,
    frames: [],
    allocated: {},
    deleted: {},
  };
  window.__atlasLab = sample;
  const load = new MutationObserver(() => {
    const stage = document.querySelector<HTMLElement>(".atlas-stage");
    if (!stage) return;
    sample.shellMs ??= Math.round(performance.now());
    if (
      stage.dataset.graphics === "ready" ||
      stage.dataset.graphics === "flat"
    ) {
      sample.resolvedGraphicsMs = Math.round(performance.now());
      load.disconnect();
    }
  });
  load.observe(document, {
    childList: true,
    subtree: true,
    attributeFilter: ["data-graphics"],
  });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      if (entry.entryType === "longtask") sample.longTasks.push(entry.duration);
      if (
        entry.entryType === "layout-shift" &&
        "hadRecentInput" in entry &&
        !entry.hadRecentInput &&
        "value" in entry
      )
        sample.shifts += Number(entry.value);
    }
  }).observe({ entryTypes: ["longtask", "layout-shift"] });
  if (!window.WebGL2RenderingContext) return;
  const gl = WebGL2RenderingContext.prototype;
  for (const key of Object.getOwnPropertyNames(gl)) {
    if (
      !/^(draw(Arrays|Elements)(Instanced)?|(create|delete)(Buffer|Texture|Program|VertexArray|Framebuffer))$/.test(
        key,
      )
    )
      continue;
    const original = Reflect.get(gl, key);
    Reflect.set(
      gl,
      key,
      function (this: WebGL2RenderingContext, ...args: unknown[]) {
        const result = Reflect.apply(original, this, args);
        if (key.startsWith("draw")) {
          sample.draws++;
          const tick = Number(document.timeline.currentTime);
          if (tick !== sample.frames.at(-1)) sample.frames.push(tick);
        } else if (result || args[0]) {
          const counts = key.startsWith("create")
            ? sample.allocated
            : sample.deleted;
          const kind = key.slice(6);
          counts[kind] = (counts[kind] ?? 0) + 1;
        }
        return result;
      },
    );
  }
}

async function readMetrics(p: Page, phase: string) {
  const { frames, longTasks, ...rest } = await p.evaluate(() => {
    const stage = document.querySelector<HTMLElement>(".atlas-stage")!;
    const gl = stage.querySelector("canvas")?.getContext("webgl2");
    const debug = gl?.getExtension("WEBGL_debug_renderer_info");
    const assets = (
      performance.getEntriesByType("resource") as PerformanceResourceTiming[]
    ).filter((item) => new URL(item.name).pathname.startsWith("/assets/"));
    return {
      ...window.__atlasLab,
      elapsedMs: Math.round(performance.now()),
      graphics: stage.dataset.graphics,
      lastRendererSample: JSON.parse(stage.dataset.metrics || "{}"),
      gpu: debug && gl ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : null,
      dpr: devicePixelRatio,
      assetEntries: assets.length,
      assetTransferBytes: assets.reduce((sum, e) => sum + e.transferSize, 0),
      assetEncodedBytes: assets.reduce((sum, e) => sum + e.encodedBodySize, 0),
    };
  });
  const gaps = frames
    .slice(1)
    .map((time, i) => time - frames[i])
    .sort((a, b) => a - b);
  console.log(
    phase,
    JSON.stringify({
      ...rest,
      drawTicks: frames.length,
      drawGapP50Ms: gaps[Math.floor(gaps.length * 0.5)] ?? null,
      drawGapP95Ms: gaps[Math.floor(gaps.length * 0.95)] ?? null,
      longTasks: longTasks.length,
      longestMs: Math.max(0, ...longTasks),
      longTaskTotalMs: longTasks.reduce((sum, time) => sum + time, 0),
    }),
  );
}
async function idle(p: Page) {
  // Camera easing can outlast two seconds on software WebGL. Report the
  // time and work until a quiet interval, and cap that wait for busy loops.
  const start = await p.evaluate(() => ({
    at: performance.now(),
    draws: window.__atlasLab.draws,
  }));
  let last = start;
  let quiet = false;
  while (!quiet && last.at - start.at < 8000) {
    await p.waitForTimeout(750);
    const now = await p.evaluate(() => ({
      at: performance.now(),
      draws: window.__atlasLab.draws,
    }));
    quiet = now.draws === last.draws;
    last = now;
  }
  await p.waitForTimeout(2000);
  const end = await p.evaluate(() => window.__atlasLab.draws);
  console.log(
    "Settle interval ms",
    Math.round(last.at - start.at),
    "draws",
    last.draws - start.draws,
    "quiet 750ms",
    quiet,
    "draws over next two seconds",
    end - last.draws,
  );
}

// Sample actual backgrounds, including gradients and the canvas. Capture a
// settled frame with glyphs hidden, then sample under the visible text ranges.
// This spot check supplements the workflow axe scans. No copy is logged.
async function contrast(p: Page) {
  const png = await p.screenshot({
    scale: "css",
    style:
      "*{-webkit-text-fill-color:transparent!important;text-shadow:none!important}",
  });
  const samples = await p.evaluate(async (data) => {
    const image = await createImageBitmap(
      new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], {
        type: "image/png",
      }),
    );
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d", { willReadFrequently: true })!;
    context.drawImage(image, 0, 0);
    image.close();
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
    );
    const range = document.createRange();
    const output = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (
        !node.textContent?.trim() ||
        !parent ||
        !parent.checkVisibility({
          opacityProperty: true,
          visibilityProperty: true,
        })
      )
        continue;
      const style = getComputedStyle(parent);
      if (!style.color.startsWith("rgb(")) continue;
      const foreground = style.color.match(/\d+/g)!.map(Number);
      const size = parseFloat(style.fontSize);
      const large =
        size >= 24 || (size >= 18.67 && Number(style.fontWeight) >= 700);
      range.selectNodeContents(node);
      for (const rect of range.getClientRects()) {
        const y = Math.floor(rect.y + rect.height / 2);
        if (y < 0 || y >= canvas.height || rect.width < 2 || rect.height < 2)
          continue;
        for (const fraction of [0.1, 0.5, 0.9]) {
          const x = Math.floor(rect.x + rect.width * fraction);
          if (x < 0 || x >= canvas.width) continue;
          const background = Array.from(
            context.getImageData(x, y, 1, 1).data.slice(0, 3),
          );
          output.push({ foreground, background, large });
        }
      }
    }
    return output;
  }, png.toString("base64"));
  function luminance(rgb: number[]) {
    const c = rgb
      .map((channel) => channel / 255)
      .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
    return c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722 + 0.05;
  }
  const pairs = new Map<string, { background: number[]; ratio: number }>();
  for (const { foreground, background, large } of samples) {
    const a = luminance(foreground),
      b = luminance(background);
    const ratio = Number((Math.max(a, b) / Math.min(a, b)).toFixed(2));
    const key = foreground.join(",") + (large ? " large" : " normal");
    if (ratio < (pairs.get(key)?.ratio ?? Infinity))
      pairs.set(key, { background, ratio });
  }
  console.log(
    "Visible opaque text samples",
    samples.length,
    "lowest sampled sRGB ratios per foreground",
    JSON.stringify(Object.fromEntries(pairs)),
  );
}

const browser = await chromium.launch();
try {
  console.log(
    "Chromium",
    browser.version(),
    platform(),
    cpus()[0].model,
    Math.round(totalmem() / 1024 ** 3),
    "GiB RAM",
    "local loopback, no CPU or network throttling. Cumulative per document, including instrumentation. Draw gaps include pauses and idle time.",
  );
  const assets = readdirSync("dist/assets").map((name) => {
    const data = readFileSync("dist/assets/" + name);
    return {
      name,
      bytes: data.byteLength,
      gzipBytes: gzipSync(data).byteLength,
    };
  });
  console.log(
    "Production assets, per-file gzip estimate",
    JSON.stringify(assets),
  );
  console.log(
    "Total dist/assets raw bytes",
    assets.reduce((n, a) => n + a.bytes, 0),
    "gzip estimate bytes",
    assets.reduce((n, a) => n + a.gzipBytes, 0),
  );
  console.log("390x844 reduced motion preview, five fresh contexts");
  for (let i = 0; i < 5; i++) {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      reducedMotion: "reduce",
      isMobile: true,
      hasTouch: true,
    });
    await page.addInitScript(observe);
    await page.goto("http://127.0.0.1:5173/", {
      waitUntil: "domcontentloaded",
    });
    await page
      .locator('button.atlas-anchor[data-slot^="Site"]')
      .first()
      .waitFor({ timeout: 8000 });
    const first = await page.evaluate(() => Math.round(performance.now()));
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(1000);
    console.log(
      "First receiving need visible ms",
      first,
      "unexpected shift sum through next second",
      await page.evaluate(() => window.__atlasLab.shifts),
    );
    if (i === 0) {
      await readMetrics(page, "Reduced");
      await contrast(page);
    }
    await page.close();
  }
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ]) {
    const mobile = width < 600;
    const p = await browser.newPage({
      viewport: { width, height },
      isMobile: mobile,
      hasTouch: mobile,
      deviceScaleFactor: mobile ? 3 : 1,
    });
    await p.addInitScript(observe);
    await p.goto("http://127.0.0.1:5173/", { waitUntil: "domcontentloaded" });
    const skip = p.getByRole("button", { name: /Skip intro/i });
    await expect(skip).toBeVisible();
    console.log(
      "Skip available ms",
      width,
      await p.evaluate(() => Math.round(performance.now())),
    );
    await expect(skip).toBeHidden({ timeout: 60000 });
    await expect(p.locator(".atlas-stage")).toHaveAttribute(
      "data-graphics",
      /^(flat|ready)$/,
      { timeout: 20000 },
    );
    await readMetrics(p, "Public intro at " + width + "x" + height);
    await idle(p);
    await contrast(p);
    await p.close();
  }
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await p.addInitScript(observe);
  await p.goto("http://127.0.0.1:5175/__local");
  await p.locator("[value=coord]").click();
  const site = p.locator('button.atlas-anchor[data-slot="Site0"]');
  await site.waitFor();
  console.log(
    "Coordinator site control visible ms",
    await p.evaluate(() => Math.round(performance.now())),
  );
  const stage = p.locator(".atlas-stage");
  await expect(stage).toHaveAttribute("data-graphics", /^(ready|flat)$/, {
    timeout: 20000,
  });
  for (const tier of ["Rich", "Balanced", "Flat"]) {
    await p.getByRole("button", { name: "Experience settings" }).click();
    const quality = p.getByRole("button", { name: tier, exact: true });
    await quality.click();
    await expect(quality).toHaveAttribute("aria-pressed", "true");
    await p.keyboard.press("Escape");
    await expect(stage).toHaveAttribute(
      "data-graphics",
      tier === "Flat" ? "flat" : "ready",
      { timeout: 20000 },
    );
    await site.click();
    await expect(p.getByRole("dialog")).toBeVisible();
    await p.keyboard.press("Escape");
    await expect(site).toBeFocused();
    await idle(p);
    await readMetrics(p, "Coordinator after site close, selected " + tier);
    await contrast(p);
  }
  await p.close();
} finally {
  await browser.close();
}
