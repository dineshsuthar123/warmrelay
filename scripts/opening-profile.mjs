// Matched production probes on a local read-only practice drive. No user session.
import { chromium, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { cpus } from "node:os";
import { mkdirSync, writeFileSync } from "node:fs";
const mode = process.argv[2] ?? "after";
if (!["before", "after", "scratch"].includes(mode))
  throw Error("before, after or scratch");
const dir =
  mode === "scratch" ? ".local/preview-captures" : "evidence/opening/" + mode;
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch();
const baseURL = "http://127.0.0.1:" + (process.env.PRACTICE_PORT || 5176);
const source = execFileSync("git", ["rev-parse", "HEAD"], {
  encoding: "utf8",
}).trim();
function instrument() {
  const now = () => Math.round(performance.now() * 10) / 10;
  const x = (window.sample = { frames: [], tasks: [], lcp: [] });
  const proto = WebGL2RenderingContext.prototype;
  let sub = 0,
    bytes = 0,
    allocated = 0,
    first;
  for (const key of ["bufferData", "bufferSubData"]) {
    const call = proto[key];
    proto[key] = function (...a) {
      const buf = a[key === "bufferData" ? 1 : 2];
      if (key === "bufferData")
        allocated += buf?.byteLength ?? (Number(buf) || 0);
      else {
        sub++;
        bytes += a[4]
          ? a[4] * buf.BYTES_PER_ELEMENT
          : buf.byteLength - (a[3] || 0) * (buf.BYTES_PER_ELEMENT || 1);
      }
      return call.apply(this, a);
    };
  }
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) {
      if (e.entryType === "longtask") x.tasks.push([e.startTime, e.duration]);
      else
        x.lcp.push([
          e.startTime,
          e.element?.tagName,
          e.url ? new URL(e.url).pathname : null,
        ]);
    }
  }).observe({ entryTypes: ["largest-contentful-paint", "longtask"] });
  document.addEventListener("clothframe", (e) => {
    const { t, film, angle, dpr, triangles, calls, adaptive } = e.detail;
    x.frames.push({
      at: now(),
      t,
      film,
      angle,
      dpr,
      adaptive,
      triangles,
      calls,
      sub,
      bytes,
      allocated,
      step: x.step,
    });
    sub = bytes = allocated = 0;
  });
  const check = () => {
    const s = document.querySelector(".atlas-stage");
    if (s) {
      x.shell ??= now();
      const c = s.querySelector("canvas");
      if (c && !first) {
        first = c;
        c.dataset.trace = "1";
        const gl = c.getContext("webgl2"),
          debug = gl?.getExtension("WEBGL_debug_renderer_info");
        x.gpu = debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL);
      }
      if (s.dataset.phase === "intro") x.skipAvailable ??= now();
      if (s.dataset.graphics === "ready") x.graphicsReady ??= now();
      if (s.dataset.phase === "ready" && !s.querySelector(".work-copy").inert) {
        const action =
          document.querySelector("dialog[open] button") ??
          s.querySelector(".work-copy button, .mast .linen");
        if (
          action &&
          action.getBoundingClientRect().height > 0 &&
          !action.disabled
        ) {
          x.task ??= now();
          if (x.skipClick) x.afterSkip ??= now();
        }
      }
      if (
        x.task &&
        (!x.skipClick || x.afterSkip) &&
        first &&
        x.graphicsReady &&
        performance.now() > 1100 &&
        s.dataset.phase === "ready"
      )
        return;
    }
    if (performance.now() < 30000) requestAnimationFrame(check);
  };
  requestAnimationFrame(check);
  window.collect = () => ({
    ...x,
    assets: performance
      .getEntriesByType("resource")
      .filter((e) => e.name.includes("/assets/"))
      .map((e) => ({
        name: new URL(e.name).pathname.split("/").at(-1),
        start: e.startTime,
        end: e.responseEnd,
        encoded: e.encodedBodySize,
        transfer: e.transferSize,
        sw: e.workerStart > 0,
      })),
    marks: performance
      .getEntriesByType("mark")
      .filter((e) => e.name.startsWith("loom-"))
      .map((e) => [e.name, e.startTime]),
    auto: document.querySelector(".atlas-stage")?.dataset.entry,
  });
}
async function profile(width, height) {
  const viewport = { width, height },
    mobile = width < 600,
    deviceScaleFactor = mobile ? 3 : 1;
  const options = {
    baseURL,
    viewport,
    deviceScaleFactor,
    hasTouch: mobile,
    isMobile: mobile,
  };
  const report = {
    source,
    viewport,
    deviceScaleFactor,
    browser: browser.version(),
    cpu: cpus()[0].model,
    os: process.platform,
    cache:
      "fresh per case except returning = reload after film; no throttling or video",
  };
  const save = () =>
    writeFileSync(
      dir + "/profile-" + width + ".json",
      JSON.stringify(report) + "\n",
    );
  for (const step of ["film", "bypass", "reduced", "direct", "coordinator"]) {
    const p = await browser.newPage({
      ...options,
      reducedMotion: step === "reduced" ? "reduce" : "no-preference",
    });
    if (step === "coordinator")
      expect(
        (
          await p.request.post("/__local", {
            form: { actor: "coord" },
            headers: { Origin: baseURL },
          })
        ).ok(),
      ).toBe(true);
    await p.addInitScript(instrument);
    await p.goto(step === "direct" ? "/#/need/A" : "/", {
      waitUntil: "domcontentloaded",
    });
    const stage = p.locator(".atlas-stage");
    if (step === "film" || step === "bypass") {
      await expect(stage).toHaveAttribute("data-phase", "intro");
      if (step === "bypass") {
        await p
          .locator(".intro-head button")
          .last()
          .evaluate((btn) => {
            window.sample.skipClick = performance.now();
            btn.click();
          });
        await p.waitForFunction(() => window.sample.afterSkip);
      }
    }
    await expect(stage).toHaveAttribute("data-phase", "ready", {
      timeout: 55000,
    });
    await p.waitForFunction(() => window.sample.task);
    if (step === "film") {
      await p.waitForTimeout(2350);
      await p.evaluate(() => document.fonts.ready);
      report.height = await p.evaluate(
        () => document.documentElement.scrollHeight,
      );
      await p.screenshot({
        fullPage: true,
        scale: "css",
        path: dir + "/public-" + width + ".png",
      });
      await p.evaluate(() => (window.sample.step = "focus"));
      await p.locator("[data-slot=Site0]").first().click();
      await expect(p.getByRole("dialog")).toBeVisible();
      await p.waitForTimeout(2250);
      report.film = await p.evaluate(() => window.collect());
      await p.keyboard.press("Escape");
      await p.waitForURL(baseURL + "/");
      await p.reload({ waitUntil: "domcontentloaded" });
      await expect(stage).toHaveAttribute("data-graphics", "ready", {
        timeout: 20000,
      });
      await p.waitForTimeout(600);
      report.returning = await p.evaluate(() => window.collect());
    } else {
      await p.waitForTimeout(1150);
      report[step] = await p.evaluate(() => window.collect());
    }
    console.log(
      width,
      step,
      report[step].task,
      report[step].graphicsReady,
      report[step].frames.length,
    );
    await p.close();
    save();
  }
}
try {
  await profile(1440, 900);
  await profile(390, 844);
} finally {
  await browser.close();
}
