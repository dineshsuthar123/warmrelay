// Uninterrupted public path in a disposable returning profile. Only local GETs.
import { chromium, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
const browser = await chromium.launch();
const dir =
  process.env.WARMRELAY_CAPTURE === "local"
    ? ".local/preview-captures"
    : "evidence/opening/after";
mkdirSync(dir, { recursive: true });
const baseURL = "http://127.0.0.1:" + (process.env.PRACTICE_PORT || 5176);
const viewport = { width: 1440, height: 900 };
try {
  const ctx = await browser.newContext({
    baseURL,
    viewport,
    recordVideo: { dir: ".local/opening-film", size: viewport },
  });
  // The first page sets the visit marker through real automatic entry.
  const first = await ctx.newPage();
  await first.goto("/");
  await first.getByRole("button", { name: "Skip intro" }).click();
  await first.close();
  const p = await ctx.newPage();
  p.setDefaultTimeout(12000);
  const api = [],
    errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith("/api/")) api.push([r.method(), path]);
  });
  const stage = p.locator(".atlas-stage");
  const button = (name) => p.getByRole("button", { name, exact: true });
  const look = async (el, block = "center") => {
    await el.evaluate(
      (n, block) => n.scrollIntoView({ behavior: "smooth", block }),
      block,
    );
    await p.waitForTimeout(1350);
  };
  await p.goto("/");
  await expect(stage).toHaveAttribute("data-entry", "visited");
  await expect(stage).toHaveAttribute("data-graphics", "ready", {
    timeout: 20000,
  });
  const canvas = await p.locator("canvas").elementHandle();
  await p.waitForTimeout(1250);
  const watch = button("Watch the opening · 16s");
  await watch.hover();
  await p.waitForTimeout(450);
  await watch.click();
  await expect(button("Skip intro")).toBeFocused();
  await expect(stage).toHaveAttribute("data-phase", "arriving", {
    timeout: 55000,
  });
  await expect(stage).toHaveAttribute("data-phase", "ready");
  await expect(button("WarmRelay drive overview")).toBeFocused();
  expect(
    await canvas.evaluate((c) => c === document.querySelector("canvas")),
  ).toBe(true);
  expect(await p.evaluate(() => scrollY)).toBe(0);
  await p.waitForTimeout(2450);
  await look(p.locator(".cloth"), "start");
  await p.locator(".cloth-need").first().click();
  await p.waitForTimeout(700);
  await look(p.locator(".source-fan"));
  await p.locator(".source-link").first().click();
  await expect(p.getByRole("dialog")).toContainText("Deliver to");
  await p.waitForTimeout(1450);
  await p.keyboard.press("Escape");
  await button("Close sources").click();
  await look(p.locator(".origins"));
  const location = p.locator(".origins summary").first();
  await location.click();
  await p.waitForTimeout(1350);
  await p.screenshot({ path: dir + "/origins.png" });
  await location.click();
  await look(p.locator(".handoff-story"));
  for (const title of ["Pickup", "Report", "Receipt"]) {
    await button(title).click();
    await p.waitForTimeout(1450);
  }
  await expect(stage).toHaveAttribute("data-final-stitch", "0");
  await look(p.locator(".cloth-end"));
  await p.waitForTimeout(1000);
  await p.locator(".cloth-end button").click();
  await expect(p.getByRole("dialog")).toBeVisible();
  await p.waitForTimeout(1700);
  await p.keyboard.press("Escape");
  await expect(p.locator(".cloth-end button")).toBeFocused();
  await p.waitForTimeout(800);
  expect(
    api.every(
      ([method, path]) => method === "GET" && path === "/api/v1/public/demo",
    ),
  ).toBeTruthy();
  expect(errors).toEqual([]);
  console.log(
    "Returning profile, natural manual playback, focus and canvas retained. Reviewed sources, origin, illustration, record and last action.",
    api.length,
    "public GETs, zero API writes.",
  );
  await ctx.close();
  execFileSync(process.env.FFMPEG || "ffmpeg", [
    "-loglevel",
    "error",
    "-y",
    "-i",
    await p.video().path(),
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-crf",
    "19",
    "-movflags",
    "+faststart",
    dir + "/watch.mp4",
  ]);
} finally {
  await browser.close();
}
