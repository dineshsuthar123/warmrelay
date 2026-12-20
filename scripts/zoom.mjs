// Optional real tab zoom pass. Use full Chromium for Testing in a fresh,
// temporary Playwright profile. The extension has no access to page contents.
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";
const extension = resolve(".local", "zoom-check");
const captures = resolve(
  process.env.WARMRELAY_CAPTURE === "local"
    ? ".local/preview-captures"
    : "evidence/opening/after",
);
mkdirSync(captures, { recursive: true });
mkdirSync(extension, { recursive: true });
writeFileSync(
  resolve(extension, "manifest.json"),
  JSON.stringify({
    manifest_version: 3,
    name: "WarmRelay local zoom check",
    version: "1.0",
    background: { service_worker: "zoom.js" },
  }),
);
writeFileSync(
  resolve(extension, "zoom.js"),
  "chrome.runtime.onInstalled.addListener(() => {})",
);
const ctx = await chromium.launchPersistentContext("", {
  channel: "chromium",
  executablePath: process.env.CHROMIUM_TEST_PATH || undefined,
  headless: true,
  viewport: null,
  args: [
    "--window-size=1440,900",
    "--force-device-scale-factor=1",
    "--disable-extensions-except=" + extension,
    "--load-extension=" + extension,
  ],
});
try {
  const worker =
    ctx.serviceWorkers()[0] ??
    (await ctx.waitForEvent("serviceworker", { timeout: 7000 }));
  const p = ctx.pages()[0];
  await p.goto("http://127.0.0.1:5173/__local");
  await p.locator("[value=coord]").click();
  const row = p
    .locator('button.atlas-anchor[data-slot^="Site"]')
    .filter({ hasText: "Site A" });
  await row.waitFor({ timeout: 10000 });
  const measure = async () =>
    p.evaluate(() => ({
      width: innerWidth,
      height: innerHeight,
      pixelRatio: devicePixelRatio,
      overflows: [
        document.documentElement,
        ...document.querySelectorAll("dialog[open]"),
      ].map((el) => el.scrollWidth - el.clientWidth),
    }));
  const initial = await measure();
  const zoom = await worker.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true });
    await chrome.tabs.setZoom(tab.id, 2);
    return chrome.tabs.getZoom(tab.id);
  });
  assert.equal(zoom, 2);
  await p.waitForFunction(() => devicePixelRatio === 2);
  const board = await measure();
  assert(Math.abs(initial.width / 2 - board.width) <= 1);
  assert.deepEqual(board.overflows, [0]);
  await p.evaluate(() => document.fonts.ready);
  await p
    .locator(
      ".atlas-stage[data-graphics=ready],.atlas-stage[data-graphics=flat]",
    )
    .waitFor();
  await p.getByRole("button", { name: /Find or act/i }).click({ trial: true });
  // Capture the physical surface without Playwright's CSS viewport clip.
  const cdp = await ctx.newCDPSession(p);
  const frame = await cdp.send("Page.captureScreenshot", {
    format: "png",
    captureBeyondViewport: false,
  });
  writeFileSync(
    resolve(captures, "zoom-200.png"),
    Buffer.from(frame.data, "base64"),
  );
  await row.focus();
  await p.keyboard.press("Enter");
  const panel = p.getByRole("dialog");
  await panel.waitFor();
  await panel.getByRole("button", { name: "Amend need" }).press("Enter");
  const form = p.getByRole("dialog").last();
  await form.getByLabel("Reason").fill("Zoom check only");
  await form
    .getByRole("button", { name: "Review changes" })
    .scrollIntoViewIfNeeded();
  const editor = await measure();
  assert(editor.overflows.every((d) => d === 0));
  await p.keyboard.press("Escape");
  await p.keyboard.press("Escape");
  await p.getByRole("dialog").first().waitFor({ state: "hidden" });
  assert(await row.evaluate((el) => el === document.activeElement));
  console.log(
    JSON.stringify(
      {
        browser: ctx.browser()?.version(),
        zoom,
        initial,
        board,
        editor,
        focusRestored: true,
      },
      null,
      2,
    ),
  );
} finally {
  await ctx.close();
}
