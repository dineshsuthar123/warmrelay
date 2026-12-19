import { test, expect } from "@playwright/test";
import { button, enter, find, panel, snap, atlasSites } from "./support";
import { mkdirSync } from "node:fs";
import { captures } from "./support";

test("Every cinematic phase can be skipped. Returning, replay, pause, keyboard and quality", async ({
  page: p,
}) => {
  test.setTimeout(150000);
  p.setDefaultTimeout(12000);
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const stage = p.locator(".atlas-stage");
  const gear = button(p, "Experience settings");
  const skip = button(p, "Skip intro");
  const runAgain = async () => {
    await enter(gear);
    await enter(button(panel(p), "Replay intro"));
    await expect(skip).toBeVisible();
  };
  // Hold only the first model download until the keyboard reaches Pause.
  // The software GPU can otherwise reach shot B while Playwright tabs.
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await p.route(
    "**/*.glb",
    async (route) => {
      await gate;
      await route.continue();
    },
    { times: 1 },
  );
  await p.goto("/");
  await expect(skip).toBeVisible();
  await expect(button(p, "Sound off")).toHaveAttribute("aria-pressed", "false");
  try {
    await enter(button(p, "Pause motion"));
    await expect(button(p, "Resume motion")).toBeVisible();
  } finally {
    release();
  }
  await expect(stage).toHaveAttribute("data-graphics", "ready", {
    timeout: 18000,
  });
  const canvas = await p.locator(".art canvas").elementHandle();
  const initial = await stage.evaluate((el) => el.getAttribute("style"));
  await p.waitForTimeout(520);
  expect(await stage.evaluate((el) => el.getAttribute("style"))).toBe(initial);
  await expect(button(p, "Resume motion")).toBeVisible();
  for (const shot of [0, 1, 2, 3, 6]) {
    console.log("Skipping phase", shot);
    if (shot) await runAgain();
    // Pause on the requested frame through the real control. Polling from
    // another process can miss a one-second cut under software rendering.
    if (shot)
      await p.waitForFunction(
        (i) => {
          const stage =
            document.querySelector<HTMLElement>(".atlas-stage.film");
          if (stage?.dataset.shot !== String(i)) return false;
          const pause = stage.querySelector<HTMLButtonElement>(
            '[aria-label="Pause motion"]',
          );
          if (!pause) return false;
          pause.click();
          return true;
        },
        shot,
        { timeout: 38000 },
      );
    await expect(button(p, "Resume motion")).toBeVisible();
    await expect(stage).toHaveAttribute("data-shot", String(shot));
    if (shot === 1) {
      await enter(button(p, "Resume motion"));
      await expect(button(p, "Pause motion")).toBeVisible();
    }
    await skip.focus();
    await expect(skip).toBeFocused();
    await p.keyboard.press("Enter");
    await expect(skip).toHaveCount(0);
    await expect(button(p, "WarmRelay drive overview")).toBeFocused();
    await expect(find(p)).toBeEnabled();
    await expect(atlasSites(p).first()).toBeVisible();
    expect(await canvas!.evaluate((el) => el.isConnected)).toBe(true);
  }
  await p.reload();
  await expect(find(p)).toBeEnabled();
  await expect(skip).toHaveCount(0);
  await enter(gear);
  await enter(button(panel(p), "Flat"));
  await expect(stage).toHaveAttribute("data-graphics", "flat");
  await expect(p.locator("canvas")).toHaveCount(0);
  await enter(button(panel(p), "Balanced"));
  await p.keyboard.press("Escape");
  await expect(gear).toBeFocused();
  await expect(stage).toHaveAttribute("data-graphics", "ready", {
    timeout: 18000,
  });
  expect(errors).toEqual([]);
});
test("Storage denied, unresolved action and deep link bypass the introduction", async ({
  browser,
}) => {
  for (const path of ["denied", "pending", "deep"]) {
    const p = await browser.newPage();
    await p.addInitScript((mode) => {
      if (mode === "denied")
        Object.defineProperty(window, "localStorage", {
          get() {
            throw new DOMException("Disabled", "SecurityError");
          },
        });
      if (mode === "pending")
        sessionStorage.setItem("pending/demo/volA", "do-not-intercept");
    }, path);
    await p.goto(
      "http://127.0.0.1:5174/" + (path === "deep" ? "#/need/A" : ""),
    );
    await expect(p.locator(".atlas-stage")).toHaveAttribute(
      "data-graphics",
      /flat|ready/,
      { timeout: 18000 },
    );
    await expect(button(p, "Skip intro")).toHaveCount(0);
    if (path !== "deep") await enter(atlasSites(p).first());
    await expect(panel(p)).toContainText("Site A");
    if (path === "pending")
      expect(
        await p.evaluate(() => sessionStorage.getItem("pending/demo/volA")),
      ).toBe("do-not-intercept");
    await p.close();
  }
});
test("Real WebGL context loss during inspection retains entered stock and focus, graphics can restart", async ({
  page: p,
}) => {
  const stage = p.locator(".atlas-stage");
  await p.goto("/__local");
  await p.locator("[value=coord]").click();
  await expect(stage).toHaveAttribute("data-graphics", "ready", {
    timeout: 18000,
  });
  await enter(find(p));
  await enter(button(panel(p), "Record stock"));
  const qty = p.getByLabel("Inspected quantity");
  await qty.fill("17");
  expect(
    await p.locator(".art canvas").evaluate((el: HTMLCanvasElement) => {
      const ext = el.getContext("webgl2")?.getExtension("WEBGL_lose_context");
      ext?.loseContext();
      return !!ext;
    }),
  ).toBe(true);
  await expect(stage).toHaveAttribute("data-graphics", "flat");
  await expect(qty).toHaveValue("17");
  await expect(qty).toBeFocused();
  await p.keyboard.press("Escape");
  await enter(button(p, "Experience settings"));
  await expect(panel(p)).toContainText(/context interrupted/i);
  await enter(button(panel(p), "Balanced"));
  await p.keyboard.press("Escape");
  await expect(stage).toHaveAttribute("data-graphics", "ready", {
    timeout: 18000,
  });
  await enter(atlasSites(p).first());
  await expect(panel(p)).toContainText("Site A");
});
test("Asset, parser and font failures preserve a usable public drive. Loading never gates entry", async ({
  browser,
}) => {
  for (const mode of ["missing", "decoder", "delayed"]) {
    const p = await browser.newPage({
      serviceWorkers: "block",
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    const stage = p.locator(".atlas-stage");
    await p.route("**/*.woff2", (r) => r.abort());
    let release!: () => void;
    const held = new Promise<void>((r) => {
      release = r;
    });
    await p.route("**/*.glb", async (r) => {
      if (mode === "delayed") {
        await held;
        return r.continue();
      }
      if (mode === "decoder")
        return r.fulfill({
          body: "invalid mesh",
          contentType: "model/gltf-binary",
        });
      return r.abort();
    });
    await p.goto("http://127.0.0.1:5174/");
    if (mode === "delayed") {
      await button(p, "Enter drive").tap();
      await expect(stage).toHaveAttribute("data-graphics", "loading");
    } else
      await expect(stage).toHaveAttribute("data-graphics", "flat", {
        timeout: 12000,
      });
    await atlasSites(p).first().tap();
    await expect(panel(p)).toContainText("Site A");
    release();
    if (mode === "delayed")
      await expect(stage).toHaveAttribute("data-graphics", "ready", {
        timeout: 18000,
      });
    await expect(panel(p)).toContainText("Site A");
    await expect(button(p, "Claim pickup")).toHaveCount(0);
    await p.close();
  }
});
test("Portrait touch entry and authored stills for reduced motion", async ({
  browser,
}) => {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  await p.goto("http://127.0.0.1:5174/");
  const stage = p.locator(".atlas-stage");
  await expect(stage).toHaveAttribute("data-graphics", "ready", {
    timeout: 18000,
  });
  await button(p, "Touch the weave").tap();
  await p.waitForTimeout(480);
  mkdirSync(captures, { recursive: true });
  await p.screenshot({ path: captures + "/opening-390.png" });
  await button(p, "Enter drive").tap();
  await button(p, "Shift view").tap();
  await p.emulateMedia({ reducedMotion: "reduce" });
  await expect(stage).toHaveAttribute("data-graphics", "flat");
  await button(p, "Experience settings").tap();
  await button(panel(p), "Replay intro").tap();
  await button(p, "Next still").tap();
  await expect(stage).toHaveAttribute("data-shot", "2");
  await button(p, "Skip intro").tap();
  await expect(p.locator(".art canvas")).toHaveCount(0);
  await snap(p, "stills-390");
  await p.close();
});
