import { expect, test, type Page, type Browser } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { writeFileSync, readFileSync } from "node:fs";
import { DeleteTableCommand } from "@aws-sdk/client-dynamodb";
const base = "http://127.0.0.1:5174";
const issues: string[] = [];
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const snap = async (p: Page, name: string) => {
  await p.evaluate(() => document.fonts.ready);
  expect(
    await p.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    name,
  ).toBeTruthy();
  await p.screenshot({ path: "evidence/" + name + ".png" });
};
async function sign(p: Page, alias: string) {
  await p.goto(base + "/__local");
  await p.locator('[value="' + alias + '"]').click();
  await expect(p.locator("h1")).toBeVisible();
}
async function account(
  browser: Browser,
  alias: string,
  width = 1440,
  height = 900,
) {
  const context = await browser.newContext({
    baseURL: base,
    viewport: { width, height },
    reducedMotion: "reduce",
  });
  const p = await context.newPage();
  p.on("pageerror", (e) => issues.push(e.message));
  await sign(p, alias);
  return p;
}
async function scan(p: Page, view: string) {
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
async function refresh(p: Page) {
  await Promise.all([
    p.waitForResponse((r) => r.url().endsWith("/board")),
    button(p, "Refresh drive").click(),
  ]);
}
const getBoard = async (p: Page) =>
  await (await p.request.get(base + "/api/v1/board")).json();
test.afterAll(async () => {
  const t = readFileSync(".local/e2e-table", "utf8");
  if (!/^WarmRelayTestUI[a-f0-9-]{36}$/.test(t))
    throw Error("Unexpected test namespace");
  Object.assign(process.env, {
    TABLE_NAME: t,
    ORG_ID: "demo",
    DYNAMODB_ENDPOINT: "http://127.0.0.1:8000",
  });
  const { reconcile } = await import("../../scripts/data");
  const result = await reconcile();
  console.log("Final UI reconciliation", result);
  expect(result.discrepancies).toEqual([]);
  const { db } = await import("../../services/api/store");
  await db().send(new DeleteTableCommand({ TableName: t }));
});
test.describe.configure({ mode: "serial" });
test("Preview, authenticated board, responsive layouts, keyboard and API latency", async ({
  browser,
  page,
}) => {
  const priv = await page.request.get("/api/v1/board");
  expect(priv.status()).toEqual(401);
  expect(priv.headers()["cache-control"]).toBe("no-store");
  await page.goto("/");
  await expect(
    page.locator(".top").getByText("Sample drive — read-only"),
  ).toBeVisible();
  await button(page, "Review match").click();
  await expect(button(page, "Claim pickup")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(button(page, "Review match")).toBeFocused();
  const p = await account(browser, "coord");
  for (const [width, height] of [
    [1440, 900],
    [1280, 800],
    [1024, 768],
    [390, 844],
    [360, 800],
    [720, 450],
  ]) {
    await p.setViewportSize({ width, height });
    await snap(p, "board-" + width);
  }
  await button(p, "Show schematic").click();
  await expect(p.locator(".schematic")).toBeVisible();
  await button(p, "Show task list").click();
  await p.setViewportSize({ width: 1440, height: 900 });
  await scan(p, "board");
  await p.evaluate(() => {
    document.documentElement.style.zoom = "2";
  });
  await button(p, "Review match").click();
  await expect(p.getByRole("dialog")).toBeVisible();
  await p.keyboard.press("Escape");
  await p.evaluate(() => {
    document.documentElement.style.zoom = "";
  });
  console.log("200% document zoom opens match. Also checked 720x450 reflow.");
  await button(p, "Search tasks").click();
  await p.getByRole("searchbox").fill("no matches");
  await button(p, "Clear filters").click();
  await expect(p.locator(".task")).toHaveCount(6);
  await p.locator(".task").first().focus();
  await p.keyboard.press("Enter");
  await p.keyboard.press("Escape");
  await button(p, "Review match").focus();
  await p.keyboard.press("Enter");
  await expect(p.getByRole("dialog")).toBeVisible();
  await scan(p, "review");
  await p.keyboard.press("Escape");
  await expect(button(p, "Review match")).toBeFocused();
  const latencies = [];
  for (let i = 0; i < 50; i++) {
    const t = performance.now();
    expect((await getBoard(p)).lots.length).toEqual(2);
    latencies.push(Math.round((performance.now() - t) * 10) / 10);
  }
  latencies.sort((a, b) => a - b);
  console.log(
    "50 sequential warm GET board p50/p95/p99 ms",
    latencies[24],
    latencies[47],
    latencies[49],
  );
  writeFileSync(
    "evidence/latency.json",
    JSON.stringify({ unit: "ms", ordered: latencies }),
  );
  await p.close();
});
test("Concurrent claim, lost pickup response, changed demand, reroute, offline reload, account isolation, receipt replay", async ({
  browser,
}) => {
  const [c, a, v1, v2, site] = await Promise.all([
    account(browser, "coord"),
    account(browser, "siteA"),
    account(browser, "volA", 390, 844),
    account(browser, "volB", 390, 844),
    account(browser, "siteB"),
  ]);
  for (const p of [v1, v2]) await p.locator(".task").first().click();
  await scan(v1, "claim");
  await snap(v1, "claim-390");
  const claims = await Promise.all(
    [v1, v2].map(async (p) => {
      const reply = p.waitForResponse(
        (r) => r.url().endsWith("/missions") && r.request().method() === "POST",
      );
      await button(p, "Claim pickup").click();
      return (await reply).status();
    }),
  );
  console.log("Two browsers", claims);
  expect([...claims].sort()).toEqual([200, 409]);
  const [v, loser] = claims[0] === 200 ? [v1, v2] : [v2, v1];
  await expect(
    loser.getByText(
      /8 blankets are still available at West Collection Point for Site C/,
    ),
  ).toBeVisible();
  await snap(loser, "contention-390");
  await expect(button(v, "Confirm collection")).toBeVisible();
  await scan(v, "reserved");
  const keys: string[] = [];
  await v.route("**/pickup", async (route) => {
    keys.push(route.request().headers()["idempotency-key"]);
    if (keys.length === 1) {
      expect((await route.fetch()).status()).toBe(200);
      await route.abort("failed");
    } else await route.continue();
  });
  await button(v, "Confirm collection").click();
  await expect(v.getByText(/Outcome unknown/)).toBeVisible();
  await snap(v, "unknown-390");
  expect((await getBoard(c)).lots[0].inTransitQty).toBe(12);
  await v.reload();
  await expect(button(v, "Check and retry safely")).toBeVisible();
  expect(keys.length).toBe(1);
  await button(v, "Check and retry safely").click();
  await expect(button(v, "Report delivery")).toBeEnabled();
  expect(keys.length).toBe(2);
  expect(keys[0]).toBe(keys[1]);
  console.log(
    "Pickup HTTP response dropped after 200, retry same key",
    keys[0] === keys[1],
  );
  await button(a, "Needs").click();
  await refresh(a);
  await button(a, "Amend need").click();
  await a.getByLabel("Target quantity").fill("0");
  await a.getByLabel("Reason").fill("Receiving room closed");
  await button(a, "Review changes").click();
  await expect(a.getByText(/Target 12 → 0/)).toBeVisible();
  await button(a, "Confirm changes").click();
  await expect(a.getByRole("dialog")).toHaveCount(0);
  await refresh(c);
  await c
    .locator(".task")
    .filter({ hasText: "With volunteer" })
    .first()
    .click();
  await expect(button(c, "Propose destination")).toBeVisible();
  await snap(c, "attention-1440");
  await button(c, "Propose destination").click();
  await c.getByLabel("New receiving site").selectOption("B");
  await c.getByLabel("Reason").fill("Site A has closed its receiving room.");
  await button(c, "Send proposal").click();
  await expect(c.getByRole("dialog")).toHaveCount(0);
  await refresh(v);
  await expect(button(v, "Accept destination")).toBeVisible();
  await button(v, "Accept destination").click();
  await expect(button(v, "Accept destination")).toHaveCount(0);
  const move = await getBoard(c);
  expect(move.needs.map((x: any) => x.inTransitQty)).toEqual([0, 12, 0]);
  expect(move.lots[0].inTransitQty).toBe(12);
  await v.setViewportSize({ width: 360, height: 800 });
  await snap(v, "mission-360");
  await v.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await v.context().setOffline(true);
  await button(v, "Report delivery").click();
  await expect(v.getByText("Saved on this device")).toBeVisible();
  await v.reload();
  await expect(v.getByText("Saved on this device")).toBeVisible();
  await expect(v.getByText("Site B", { exact: true })).toBeVisible();
  await snap(v, "offline-360");
  const pending = await v.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const req = indexedDB.open("warmrelay");
      req.onsuccess = () => resolve(req.result);
    });
    const rows = db.transaction("reports").objectStore("reports").getAll();
    return new Promise<any[]>(
      (resolve) => (rows.onsuccess = () => resolve(rows.result)),
    );
  });
  expect(pending).toHaveLength(1);
  expect(pending[0].body.needId).toBe("B");
  const context = v.context();
  await v.close();
  await context.setOffline(false);
  const switched = await context.newPage();
  const reports: string[] = [];
  switched.on("request", (r) => {
    if (r.url().endsWith("delivery-reports"))
      reports.push(r.headers()["idempotency-key"]);
  });
  await sign(switched, claims[0] === 200 ? "volB" : "volA");
  await expect(switched.getByText("Saved on this device")).toHaveCount(0);
  expect(reports).toHaveLength(0);
  await sign(switched, claims[0] === 200 ? "volA" : "volB");
  await expect(switched.getByText(/Report received/).first()).toBeVisible();
  expect(reports).toEqual([pending[0].key]);
  console.log("Original report replayed once after account switch");
  await refresh(site);
  const receipt = site
    .locator(".contextpanel")
    .getByRole("button", { name: "Confirm receipt" });
  await receipt.click();
  await site.getByRole("checkbox").check();
  await scan(site, "receipt");
  const response = site.waitForResponse((r) => r.url().endsWith("/receipts"));
  await receipt.click();
  const received = await response;
  expect(received.status()).toBe(200);
  const replay = await site.request.post(received.url(), {
    headers: {
      Origin: base,
      "Idempotency-Key": received.request().headers()["idempotency-key"],
    },
    data: received.request().postDataJSON(),
  });
  expect(await replay.json()).toEqual(await received.json());
  const final = await getBoard(c);
  expect(final.needs[1].fulfilledQty).toBe(12);
  expect(final.lots[0].deliveredQty).toBe(12);
  expect(
    final.activity.filter((e: any) => e.command === "receipts"),
  ).toHaveLength(1);
  expect((await getBoard(switched)).session.activeMissionId).toBeUndefined();
  console.log(
    "L1 delivered",
    final.lots[0].deliveredQty,
    "B fulfilled",
    final.needs[1].fulfilledQty,
    "audit",
    final.activity.map((e: any) => e.command),
  );
  await refresh(c);
  await button(c, "Activity").click();
  await snap(c, "activity-1440");
  await scan(c, "history");
  expect(issues).toEqual([]);
  await Promise.all([c, a, loser, site, switched].map((x) => x.close()));
});

test("Cross-tab outbox, auth failure, mismatch and coordinator full return", async ({
  browser,
}) => {
  const p = await account(browser, "volA", 390, 844),
    c = await account(browser, "coord");
  await p.locator(".task").first().click();
  await button(p, "Claim pickup").click();
  await button(p, "Confirm collection").click();
  await expect(button(p, "Report delivery")).toBeEnabled();
  const other = await p.context().newPage();
  await other.goto(base);
  await expect(button(other, "Report delivery")).toBeEnabled();
  await p.context().setOffline(true);
  await button(p, "Report delivery").click();
  await expect(p.getByText("Saved on this device")).toBeVisible();
  await button(other, "Report delivery").click();
  await expect(other.getByText(/Another report is pending/)).toBeVisible();
  await other.close();
  let failed = false;
  await p.route("**/delivery-reports", async (route) => {
    failed = true;
    await route.fulfill({
      status: 401,
      json: { code: "UNAUTHORIZED", detail: "Sign in again." },
    });
  });
  await p.context().setOffline(false);
  await expect.poll(() => failed).toBe(true);
  await expect(p.getByText(/Sign in as the same volunteer/)).toBeVisible();
  await expect(p.getByText("Saved on this device")).toBeVisible();
  await p.unroute("**/delivery-reports");
  await p.reload();
  await expect(
    p.getByText("Reported delivered", { exact: true }),
  ).toBeVisible();
  await refresh(c);
  await c
    .locator(".task")
    .filter({ hasText: "Reported delivered" })
    .first()
    .click();
  await button(c, "Report a problem").click();
  await c.getByLabel("Actual quantity, if known").fill("5");
  await c.getByLabel("Reason").fill("Bundle count disagrees with the log");
  await button(c, "Record incident").click();
  await expect(c.getByRole("dialog")).toHaveCount(0);
  const unsettled = await getBoard(c);
  expect(unsettled.lots[1].inTransitQty).toBe(8);
  expect(unsettled.lots[1].deliveredQty).toBe(0);
  expect(
    unsettled.activity.filter((e: any) => e.command === "delivery-reports"),
  ).toHaveLength(2);
  await c
    .locator(".task")
    .filter({ hasText: "Custody awaiting reconciliation" })
    .click();
  await button(c, "Confirm full return").click();
  await c.getByLabel("Reason").fill("Recounted all eight at West");
  await c.getByRole("checkbox").check();
  await button(c, "Confirm full return").click();
  await expect(c.getByRole("dialog")).toHaveCount(0);
  const after = await getBoard(c);
  expect(after.lots[1].availableQty).toBe(8);
  expect(after.lots[1].receivedQty).toBe(8);
  expect(after.needs[2].openBalance).toBe(8);
  console.log(
    "Two offline tabs retained one report through 401. Mismatch left 8 in transit. Full return restored 8 available.",
  );
  await p.close();
  await c.close();
});
test("Service failure preserves input, same-key recovery, locations, adjustments, need form and broken schematic", async ({
  browser,
}) => {
  const p = await account(browser, "coord", 360, 800);
  await button(p, "Record stock").click();
  await button(p, "Add collection point").click();
  await p
    .getByLabel("Name")
    .fill(
      "A very long fictional name for another collection point near the metro station",
    );
  await button(p, "Save location").click();
  await expect(p.getByLabel("Inspected quantity")).toBeVisible();
  await expect(p.locator("select[name=place] option:checked")).toHaveText(
    /very long fictional/,
  );
  await p.getByLabel("Inspected quantity").fill("3");
  await p.getByRole("checkbox").check();
  await scan(p, "stock form");
  const ids: string[] = [];
  await p.route("**/lots", async (route) => {
    ids.push(route.request().headers()["idempotency-key"]);
    if (ids.length === 1)
      return route.fulfill({
        status: 503,
        json: {
          code: "SERVICE_TEMPORARILY_UNAVAILABLE",
          detail: "Unavailable.",
        },
      });
    return route.continue();
  });
  await button(p, "Save stock").click();
  await expect(button(p, "Check and retry safely")).toBeVisible();
  await expect(p.getByLabel("Inspected quantity")).toHaveValue("3");
  await button(p, "Check and retry safely").click();
  await expect(p.getByRole("dialog")).toHaveCount(0);
  expect(ids).toHaveLength(2);
  expect(ids[0]).toBe(ids[1]);
  await button(p, "Menu").click();
  await button(p, "Inventory").click();
  await expect(p.locator(".record")).toHaveCount(3);
  await snap(p, "inventory-360");
  await button(p, "Correct available stock").first().click();
  await p.getByLabel("Write off from available").fill("1");
  await p.getByLabel("Reason").fill("Inspection damage");
  await button(p, "Write off available stock").click();
  await expect(p.getByRole("dialog")).toHaveCount(0);
  const stock = await getBoard(p);
  expect(stock.lots.reduce((a: number, x: any) => a + x.writtenOffQty, 0)).toBe(
    1,
  );
  await button(p, "Menu").click();
  await button(p, "Needs").click();
  await button(p, "Record need").click();
  await button(p, "Add receiving site").click();
  await p.getByLabel("Name").fill("Sample east");
  await button(p, "Save location").click();
  await p.getByLabel("Target quantity").fill("2");
  await button(p, "Confirm need").click();
  await expect(p.getByRole("dialog")).toHaveCount(0);
  expect((await getBoard(p)).needs).toHaveLength(4);
  await p.setViewportSize({ width: 1280, height: 800 });
  // Break the optional SVG projection only. API data and list rendering remain intact.
  await p.addInitScript(() => {
    const create = document.createElementNS.bind(document);
    document.createElementNS = ((ns: string, n: string, ...args: any[]) => {
      if (n === "pattern") throw Error("Simulated SVG layer failure");
      return create(ns, n, ...args);
    }) as typeof document.createElementNS;
  });
  await p.reload();
  await expect(p.getByText(/Schematic unavailable/)).toBeVisible();
  await button(p, "Review match").click();
  await expect(p.getByText("Deliver to", { exact: true })).toBeVisible();
  console.log(
    "503 preserved quantity. Same key recovered. Added two location types, stock and demand. Form and task list work after simulated SVG failure.",
  );
  await p.close();
});
