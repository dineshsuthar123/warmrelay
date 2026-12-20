import { test, expect } from "@playwright/test";
import { button, enter, find, sign, panel } from "./support";

test("Returning public Watch reuses one load, works without audio, and leaves the home controls available", async ({
  page: p,
}) => {
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.addInitScript(() => {
    localStorage.setItem("warmrelay:atlas:visited", "1");
    AudioContext.prototype.resume = () =>
      Promise.reject(new DOMException("Sound refused", "NotAllowedError"));
  });
  let release!: () => void;
  const wait = new Promise<void>((r) => (release = r));
  let loads = 0;
  await p.route("**/*.glb", async (r) => {
    loads++;
    await wait;
    await r.continue();
  });
  const watch = button(p, "Watch the opening · 16s");
  const stage = p.locator(".atlas-stage");
  const skip = button(p, "Skip intro");
  try {
    await p.goto("/", { waitUntil: "domcontentloaded" });
    await expect(stage).toHaveAttribute("data-entry", "visited");
    await expect(watch).toBeInViewport({ ratio: 1 });
    await enter(watch);
    await expect(skip).toBeFocused();
    await expect(find(p)).toHaveCount(0);
    await expect(stage).toContainText("Loading textile scene");
    await button(p, "Sound off").click();
    await expect(button(p, "Sound off")).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await enter(skip);
    await expect(button(p, "WarmRelay drive overview")).toBeFocused();
    await watch.evaluate((el) => {
      if (el instanceof HTMLButtonElement) {
        el.click();
        el.click();
      }
    });
    await expect(stage).toHaveAttribute("data-phase", "intro");
    await button(p, "Enter drive").click();
    await expect(stage).toHaveAttribute("data-phase", "ready");
  } finally {
    release();
  }
  await expect(stage).toHaveAttribute("data-graphics", "ready", {
    timeout: 20000,
  });
  await expect(skip).toHaveCount(0);
  await expect(p.locator("canvas")).toHaveCount(1);
  expect(loads).toBe(1);
  expect(errors).toEqual([]);
});

test("Coordinator Watch is deliberate. Reduced motion, pending work and open drafts take priority", async ({
  page: p,
}) => {
  await sign(p, "coord");
  await expect(button(p, "Skip intro")).toHaveCount(0);
  await enter(button(p, "Watch the opening · 16s"));
  await expect(button(p, "Skip intro")).toBeFocused();
  await enter(button(p, "Skip intro"));
  await p.emulateMedia({ reducedMotion: "reduce" });
  const stage = p.locator(".atlas-stage"),
    story = button(p, "View the opening story");
  await expect(stage).toHaveAttribute("data-entry", "manual");
  await expect(button(p, "Skip intro")).toHaveCount(0);
  await enter(story);
  await expect(button(p, "Skip intro")).toBeFocused();
  await enter(button(p, "Next still"));
  await expect(stage).toHaveAttribute("data-shot", "2");
  await expect(p.locator("canvas")).toHaveCount(0);
  await p.keyboard.press("Escape");
  await expect(button(p, "WarmRelay drive overview")).toBeFocused();
  await enter(find(p));
  await enter(button(panel(p), "Record stock"));
  await p.getByLabel("Inspected quantity").fill("15");
  await expect(p.locator(".watch-opening")).toBeDisabled();
  await expect(p.getByLabel("Inspected quantity")).toHaveValue("15");
  await p.keyboard.press("Escape");
  // A report belonging to another session is enough to suppress takeover.
  await p.evaluate(() =>
    sessionStorage.setItem("pending/demo/volA", "unresolved"),
  );
  await enter(story);
  await expect(stage).toContainText("Check device storage");
  await expect(stage).toHaveAttribute("data-phase", "ready");
  expect(
    await p.evaluate(() => sessionStorage.getItem("pending/demo/volA")),
  ).toBe("unresolved");
});

test("Compact direct entry defers optional requests and a late eligibility check cannot replace a new route", async ({
  page: p,
}) => {
  const scene: string[] = [];
  p.on("request", (r) => {
    if (/\.glb$|RelayScene-/.test(r.url())) scene.push(r.url());
  });
  await p.goto("/#/inventory");
  const stage = p.locator(".atlas-stage");
  await expect(stage).toHaveAttribute("data-deferred", "true");
  await expect(p.locator(".lot-fold")).toHaveCount(2);
  expect(scene).toEqual([]);
  await button(p, "WarmRelay drive overview").click();
  await expect(stage).toHaveAttribute("data-graphics", "ready", {
    timeout: 20000,
  });
  expect(scene.filter((s) => s.endsWith(".glb"))).toHaveLength(1);
  await p.evaluate(() => {
    // Keep the real IndexedDB open result pending at the application boundary.
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (...args) {
      const r = open.apply(this, args);
      r.addEventListener(
        "success",
        (e) => {
          e.stopImmediatePropagation();
          document.documentElement.dataset.waiting = "true";
          window.addEventListener(
            "resume-check",
            () => r.dispatchEvent(new Event("success")),
            { once: true },
          );
        },
        { once: true },
      );
      return r;
    };
  });
  await enter(button(p, "Watch the opening · 16s"));
  await expect(p.locator("html")).toHaveAttribute("data-waiting", "true");
  await p.evaluate(() => {
    location.hash = "/need/A";
  });
  await expect(panel(p)).toContainText("Site A");
  await p.evaluate(() => window.dispatchEvent(new Event("resume-check")));
  await p.keyboard.press("Escape");
  await expect(stage).toHaveAttribute("data-phase", "ready");
  await expect(button(p, "Skip intro")).toHaveCount(0);
});
