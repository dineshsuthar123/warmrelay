// Trace real production frames on an existing read-only practice preview.
// Browser rAF rectangles and renderer submissions are independent samples.
import { chromium, expect } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { cpus, totalmem } from "node:os";
const root =
  process.env.WARMRELAY_CAPTURE === "local"
    ? ".local/preview-captures"
    : "evidence/opening/after";
mkdirSync(root, { recursive: true });
const browser = await chromium.launch();
const source = execFileSync("git", ["rev-parse", "HEAD"], {
  encoding: "utf8",
}).trim();
const host = {
  source,
  browser: browser.version(),
  os: process.platform,
  cpu: cpus()[0].model,
  ramGiB: Math.round(totalmem() / 2 ** 30),
  cache: "fresh browser context, loopback, recording on",
};
function observe() {
  const trace = (window.clothTrace = {
    frames: [],
    renders: [],
    shifts: [],
    tasks: [],
    visibility: [],
  });
  const now = () => Math.round(performance.now() * 10) / 10;
  document.addEventListener("visibilitychange", () =>
    trace.visibility.push([now(), document.visibilityState]),
  );
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) {
      if (e.entryType === "longtask")
        trace.tasks.push([e.startTime, e.duration]);
      if (e.entryType === "layout-shift" && !e.hadRecentInput)
        trace.shifts.push([e.startTime, e.value]);
    }
  }).observe({ entryTypes: ["layout-shift", "longtask"] });
  document.addEventListener("clothframe", (e) => {
    const {
      t,
      film,
      size,
      pose,
      angle,
      dpr,
      adaptive,
      calls,
      triangles,
      exposure,
    } = e.detail;
    trace.renders.push({
      at: now(),
      t,
      film,
      size,
      pose,
      angle,
      dpr,
      adaptive,
      calls,
      triangles,
      exposure,
    });
  });
  let first,
    drive,
    observed = false;
  const rect = (el) => {
    const { x, y, width, height } = el.getBoundingClientRect();
    return [x, y, width, height];
  };
  function read() {
    const stage = document.querySelector(".atlas-stage"),
      canvas = stage?.querySelector("canvas");
    if (stage && canvas) {
      if (!first) {
        first = canvas;
        drive = stage;
        canvas.dataset.trace = "1";
        const gl = canvas.getContext("webgl2"),
          ext = gl.getExtension("WEBGL_debug_renderer_info");
        trace.gpu = ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
      }
      const phase = stage.dataset.phase;
      if (phase === "intro") observed = true;
      if (observed) {
        const labels = stage.querySelector(".atlas-labels");
        const visible = Number(getComputedStyle(labels).opacity) > 0;
        const pins = visible
          ? [...labels.children].map((el) => [
              el.dataset.slot,
              !!el.style.getPropertyValue("--x") &&
                !!el.style.getPropertyValue("--y"),
              ...rect(el),
            ])
          : [];
        trace.frames.push({
          at: now(),
          phase,
          same:
            drive === stage &&
            first === canvas &&
            document.querySelectorAll("canvas").length === 1,
          box: rect(canvas),
          pins,
          blocked: labels.inert,
        });
      }
    }
    if (!trace.stop) requestAnimationFrame(read);
  }
  read();
}
function stats(t, start, end) {
  const times = t.renders
    .filter((f) => f.at >= start && f.at < end)
    .map((f) => f.at);
  // Include intervals crossing phase edges. No long-frame exclusion.
  const gaps = t.renders
    .slice(1)
    .flatMap((r, i) =>
      r.at >= start && r.at < end ? [r.at - t.renders[i].at] : [],
    )
    .sort((a, b) => a - b);
  const tasks = t.tasks.filter(([s]) => s >= start && s < end);
  return {
    ms: Math.round(end - start),
    frames: times.length,
    gapMedian: gaps[Math.floor(gaps.length * 0.5)],
    gap95: gaps[Math.floor(gaps.length * 0.95)],
    longestGap: Math.max(0, ...gaps),
    longTasks: tasks.length,
    maxLongTask: Math.max(0, ...tasks.map((t) => t[1])),
    shifts: t.shifts
      .filter(([s]) => s >= start && s < end)
      .reduce((a, b) => a + b[1], 0),
  };
}
async function trace(width, height, adjust = false) {
  const viewport = { width, height };
  const ctx = await browser.newContext({
    baseURL: "http://127.0.0.1:" + (process.env.PRACTICE_PORT || 5176),
    viewport,
    deviceScaleFactor: width < 600 ? 3 : 1,
    isMobile: width < 600,
    hasTouch: width < 600,
    recordVideo: { dir: ".local/cloth-film", size: viewport },
  });
  const p = await ctx.newPage();
  const name = adjust ? "adjusted" : String(width);
  const api = [];
  p.on("request", (r) => {
    if (r.url().includes("/api/"))
      api.push([r.method(), new URL(r.url()).pathname]);
  });
  await p.addInitScript(observe);
  await p.goto("/");
  const stage = p.locator(".atlas-stage");
  await expect(stage).toHaveAttribute("data-phase", "intro");
  await expect(stage).toHaveAttribute("data-graphics", "ready", {
    timeout: 20000,
  });
  if (adjust) {
    await p.waitForTimeout(800);
    // A headless lifecycle freeze does not deliver a real OS visibility event.
    const visibility = (hidden) =>
      p.evaluate((hidden) => {
        for (const key of ["hidden", "visibilityState"]) delete document[key];
        if (hidden)
          Object.defineProperties(document, {
            hidden: { configurable: true, value: true },
            visibilityState: { configurable: true, value: "hidden" },
          });
        document.dispatchEvent(new Event("visibilitychange"));
      }, hidden);
    await visibility(true);
    await p.waitForTimeout(400);
    const cursor = () => p.evaluate(() => window.clothTrace.renders.at(-1)?.t);
    const held = await cursor();
    expect(held).toBeGreaterThan(0);
    await p.waitForTimeout(750);
    expect(await cursor()).toBe(held);
    await visibility(false);
    await p.setViewportSize({ width: 844, height: 390 });
    await p.waitForTimeout(1000);
    await p.setViewportSize(viewport);
    await expect(stage).toHaveAttribute("data-phase", "arriving", {
      timeout: 50000,
    });
    await p.locator(".film-foot button").click({ timeout: 2000 });
  }
  await expect(stage).toHaveAttribute("data-phase", "ready", {
    timeout: 55000,
  });
  await p.waitForTimeout(2250);
  const t = await p.evaluate(() => {
    window.clothTrace.stop = true;
    return window.clothTrace;
  });
  const film = t.frames.filter((f) => f.phase !== "ready");
  const before = film.at(-1),
    after = t.frames.find((f) => f.phase === "ready");
  const last = t.renders.filter((f) => f.film).at(-1),
    next = t.renders.find((f) => f.at > last.at);
  expect(before.phase).toBe("arriving");
  expect(before.pins.length).toBeGreaterThanOrEqual(5);
  expect(
    t.frames.every((f) => f.same && f.blocked === (f.phase !== "ready")),
  ).toBeTruthy();
  expect(t.frames.every((f) => f.pins.every((pin) => pin[1]))).toBeTruthy();
  const start = t.renders.find((r) => r.film).at;
  const arrival = film.find((f) => f.phase === "arriving").at;
  const terminal = t.frames.filter((f) => f.at >= before.at);
  const delta = Math.max(
    ...terminal.flatMap((f) =>
      f.pins.map(([slot, , x, y]) => {
        const q = before.pins.find((a) => a[0] === slot);
        return Math.hypot(q[2] - x, q[3] - y);
      }),
    ),
  );
  const bounds = Math.max(
    ...terminal.flatMap((f) =>
      f.box.map((v, i) => Math.abs(v - before.box[i])),
    ),
  );
  expect(bounds).toBeLessThanOrEqual(1);
  const playback = t.renders.filter((r) => r.film);
  expect(playback.every((f, i) => !i || f.t >= playback[i - 1].t)).toBe(true);
  if (!adjust) {
    expect(delta).toBeLessThanOrEqual(1);
    expect(next.pose).toEqual(last.pose);
    expect(next.adaptive).toBe(last.adaptive);
    expect(
      await p.evaluate(() => document.activeElement === document.body),
    ).toBe(true);
    expect(next.dpr).toBe(last.dpr);
    expect(next.exposure).toBe(last.exposure);
  } else {
    expect(last.angle).not.toBe(0);
    expect(next.angle).toEqual(last.angle);
    expect(t.visibility.map((x) => x[1])).toContain("hidden");
    expect(playback.some((r) => r.size[0] === 844)).toBe(true);
  }
  const result = {
    ...host,
    name,
    simulatedVisibility: adjust,
    viewport,
    quality: width < 600 ? "balanced" : "rich",
    gpu: t.gpu,
    dpr: last.dpr,
    anchorDelta: delta,
    canvasDelta: bounds,
    home: before.box,
    loading: stats(t, 0, start),
    active: stats(t, start, arrival),
    arrival: stats(t, arrival, after.at),
    homeTwoSeconds: stats(t, after.at, after.at + 2000),
  };
  console.log(JSON.stringify(result));
  await p.locator(".cloth").evaluate((el) => el.scrollIntoView());
  await p.waitForTimeout(450);
  const activeStart = await p.evaluate(() => performance.now());
  const hits = [];
  for (const item of await p.locator(".cloth-need").all()) {
    hits.push(
      await item.evaluate(
        (el) =>
          new Promise((resolve) => {
            const start = performance.now();
            el.click();
            requestAnimationFrame(() =>
              requestAnimationFrame(() => resolve(performance.now() - start)),
            );
          }),
      ),
    );
    await expect(p.locator(".source-fan")).toBeVisible();
    await p.locator(".source-fan .text").last().click();
  }
  await p.waitForTimeout(500);
  const idleStart = await p.evaluate(() => performance.now());
  await p.waitForTimeout(5900);
  const end = await p.evaluate(() => ({
    ...window.clothTrace,
    end: performance.now(),
  }));
  result.inspection = stats(end, activeStart, idleStart);
  result.clickToSecondRafMs = hits;
  result.idle = stats(end, idleStart, end.end);
  result.api = api;
  expect(api.every((a) => a[0] === "GET")).toBeTruthy();
  expect(result.idle.frames).toBe(0);
  console.log(
    name,
    JSON.stringify({
      clickToSecondRafMs: hits,
      inspection: result.inspection,
      idle: result.idle,
    }),
  );
  writeFileSync(
    root + "/trace-" + name + ".json",
    JSON.stringify({ result, ...end }) + "\n",
  );
  await ctx.close();
  if (!adjust)
    execFileSync(process.env.FFMPEG || "ffmpeg", [
      "-v",
      "error",
      "-y",
      "-i",
      await p.video().path(),
      "-t",
      String((after.at + 2180) / 1000),
      "-c:v",
      "libx264",
      "-crf",
      "18",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      root + "/arrival-" + width + ".mp4",
    ]);
}
try {
  for (const [w, h, adjust] of [
    [1440, 900, false],
    [390, 844, false],
    [390, 844, true],
  ]) {
    if (
      !process.argv[2] ||
      process.argv[2] === (adjust ? "adjusted" : String(w))
    )
      await trace(w, h, adjust);
  }
} finally {
  await browser.close();
}
