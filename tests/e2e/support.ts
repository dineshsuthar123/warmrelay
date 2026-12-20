import {
  expect,
  type Page,
  type Browser,
  type Locator,
} from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import type { Board, Need, Result } from "../../packages/contracts";

export const base = "http://127.0.0.1:5174";
export const captures =
  process.env.WARMRELAY_CAPTURE === "local"
    ? ".local/preview-captures"
    : "evidence/opening/after";
export const issues: string[] = [];
export const button = (p: Page | Locator, name: string) =>
  p.getByRole("button", { name, exact: true });
export const panel = (p: Page) => p.getByRole("dialog").last();
// Visit real keyboard stops. Focus may land on an intermediate close
// or dismiss control, but must never leak to the page behind the dialog.
export async function tabTo(p: Page, target: Locator) {
  await expect(target).toBeEnabled();
  for (let i = 0; i < 20; i++) {
    if (await target.evaluate((el) => document.activeElement === el)) return;
    await p.keyboard.press("Tab");
    await expect
      .poll(() =>
        panel(p).evaluate((el) => el.contains(document.activeElement)),
      )
      .toBe(true);
  }
  await expect(target).toBeFocused();
}
export const enter = async (locator: Locator) => {
  await expect(locator).toBeEnabled();
  await locator.scrollIntoViewIfNeeded();
  await locator.focus();
  await expect(locator).toBeFocused();
  await locator.press("Enter");
};
// Exercise the same visible launcher as a keyboard-only user. Never
// navigate around role filters by assigning a route programmatically.
export const find = (p: Page) =>
  p.getByRole("button", { name: /^Find or act/i });
export async function launch(p: Page, action: string) {
  await enter(find(p));
  await enter(button(panel(p), action));
}
export const atlasSites = (p: Page) =>
  p.locator('button.atlas-anchor[data-slot^="Site"]');
export const atlasDepots = (p: Page) =>
  p.locator('button.atlas-anchor[data-slot^="Depot"]');

export async function snap(p: Page, name: string) {
  mkdirSync(captures, { recursive: true });
  await p.evaluate(() => document.fonts.ready);
  await checkReflow(p, name);
  await p.screenshot({
    path: captures + "/" + name + ".png",
    animations: "disabled",
  });
}
export async function checkReflow(p: Page, name: string) {
  await expect
    .poll(
      () =>
        p.evaluate(() =>
          [
            document.documentElement,
            ...document.querySelectorAll<HTMLElement>("dialog[open]"),
          ]
            .map((x) => x.scrollWidth - x.clientWidth)
            .reduce((a, b) => Math.max(a, b), 0),
        ),
      { message: "Horizontal page or dialog overflow on " + name },
    )
    .toEqual(0);
}
export async function sign(p: Page, alias: string) {
  await p.goto(base + "/__local");
  await p.locator('[value="' + alias + '"]').click();
  await expect(p.getByRole("heading", { level: 1 }).first()).toBeVisible();
}

export async function account(
  browser: Browser,
  alias: string,
  width = 1440,
  height = 900,
) {
  const context = await browser.newContext({
    baseURL: base,
    viewport: { width, height },
    reducedMotion: "reduce",
    isMobile: width <= 620,
    hasTouch: width <= 620,
  });
  const p = await context.newPage();
  context.on("weberror", (error) => issues.push(error.error().message));
  p.setDefaultTimeout(10000);
  await sign(p, alias);
  return p;
}

export async function scan(p: Page, view: string) {
  const result = await new AxeBuilder({ page: p }).analyze();
  const problems = result.violations.map((x) => ({
    id: x.id,
    impact: x.impact,
    nodes: x.nodes.map((n) => n.target),
  }));
  console.log("axe", view, JSON.stringify(problems));
  expect
    .soft(problems.filter((x) => ["critical", "serious"].includes(x.impact!)))
    .toEqual([]);
}
export async function refresh(p: Page) {
  await Promise.all([
    p.waitForResponse((r) => r.url().endsWith("/board") && r.status() === 200),
    button(p, "Refresh drive").click(),
  ]);
}
export const getBoard = async (p: Page): Promise<Board> => {
  const r = await p.request.get(base + "/api/v1/board");
  expect(r.status()).toBe(200);
  return await r.json();
};
export async function submit(
  p: Page,
  path: string,
  data: object,
  method = "POST",
  expected = 200,
): Promise<Result> {
  const response = await p.request.fetch("/api/v1/" + path, {
    method,
    data,
    headers: { Origin: base, "Idempotency-Key": randomUUID() },
  });
  expect(response.status(), await response.text()).toBe(expected);
  return await response.json();
}
export async function revise(p: Page, id: string, changes: Partial<Need>) {
  const need = (await getBoard(p)).needs.find((n) => n.id === id)!;
  const {
    start,
    end,
    targetQty,
    status,
    urgency,
    validUntil,
    instructions,
    version,
  } = need;
  return submit(
    p,
    "needs/" + id,
    {
      start,
      end,
      targetQty,
      status,
      urgency,
      validUntil,
      instructions,
      version,
      ...changes,
      reason: "Second device corrected this request",
    },
    "PATCH",
  );
}
export async function storedReports(p: Page, update?: object) {
  return p.evaluate(async (entry) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("warmrelay");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const tx = db.transaction("reports", entry ? "readwrite" : "readonly");
    const store = tx.objectStore("reports");
    if (entry) store.put(entry, "demo/volA");
    const rows = store.getAll();
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
    db.close();
    return rows.result;
  }, update);
}
