import { test, expect } from "@playwright/test";
import {
  account,
  enter,
  button,
  snap,
  scan,
  launch,
  getBoard,
  panel,
  checkReflow,
  base,
} from "./support";
import type { Board } from "../../packages/contracts";

// These tests run before drive.spec.ts's serial mutations. Fixture variants
// alter only the reading projection, never successful command responses.
test("Inspect all six pairings in place without allocating, retain keyboard focus and the stock pool", async ({
  browser,
}) => {
  const p = await account(browser, "coord", 1024, 768);
  const before = await getBoard(p);
  const requests: string[] = [];
  p.on("request", (r) => {
    if (r.url().includes("/api/") && r.method() !== "GET")
      requests.push(r.method());
  });
  const fields = p.locator(".cloth-need");
  await expect(fields).toHaveCount(3);
  const seen = new Set<string>();
  for (const field of await fields.all()) {
    await enter(field);
    const matches = p.locator(".source-link");
    await expect(matches).toHaveCount(2);
    const site = await field.locator(".place").innerText();
    for (const match of await matches.all()) {
      seen.add(site + " " + (await match.locator("strong").innerText()));
      await enter(match);
      await expect(panel(p)).toContainText("Deliver to");
      await expect(panel(p)).toContainText(site);
      await expect(button(p, "Claim pickup")).toHaveCount(0);
      await p.keyboard.press("Escape");
      await expect(match).toBeFocused();
    }
    await p.keyboard.press("Escape");
    await expect(field).toBeFocused();
    await expect(matches).toHaveCount(0);
  }
  expect(seen.size).toBe(6);
  const after = await getBoard(p);
  expect(after.lots).toEqual(before.lots);
  expect(after.missions).toEqual(before.missions);
  expect(after.needs).toEqual(before.needs);
  expect(requests).toEqual([]);
  // Changing priority and facts on a background poll must not move a
  // keyboard target to another position or replace the selected identity.
  const a = p.locator('[data-field="A"] .cloth-need');
  await enter(a);
  await expect(a).toBeFocused();
  const idx = await fields.evaluateAll((els) =>
    els.findIndex((el) => el === document.activeElement),
  );
  await p.route("**/api/v1/board", async (r) => {
    const response = await r.fetch(),
      board: Board = await response.json();
    for (const n of board.needs) n.urgency = n.id === "A" ? "NORMAL" : "HIGH";
    await r.fulfill({ response, json: board });
  });
  await expect(a).toContainText("Standard priority", { timeout: 14000 });
  expect(
    await fields.evaluateAll((els) =>
      els.findIndex((el) => el === document.activeElement),
    ),
  ).toBe(idx);
  await expect(a).toHaveAttribute("aria-expanded", "true");
  await expect(p.locator(".source-fan h3")).toContainText("Request #A");
  await p.close();
});

test("Full receiving surface at seven sizes, static and touch access, restricted read projections", async ({
  browser,
}) => {
  const p = await account(browser, "coord");
  const cloth = p.locator(".cloth");
  for (const [w, h] of [
    [1440, 900],
    [1280, 800],
    [1024, 768],
    [768, 1024],
    [390, 844],
    [360, 800],
    [720, 450],
  ]) {
    await p.setViewportSize({ width: w, height: h });
    await p.mouse.move(1, 1);
    await cloth.evaluate((el) => el.scrollIntoView());
    await snap(p, "working-" + w);
    if (w >= 1024)
      for (const need of await cloth.locator(".cloth-need").all())
        await expect(need).toBeInViewport({ ratio: 1 });
    if (w === 1024 || w === 390) {
      await enter(cloth.locator(".cloth-need").first());
      await snap(p, "source-" + w);
      if (w === 390) await scan(p, "opened sources");
      await enter(button(p, "Close sources"));
    }
  }
  await p.close();
  const r = await account(browser, "siteA", 390, 844);
  await expect(r.locator(".cloth-need")).toHaveCount(1);
  await expect(r.locator(".origin,.source-link,.custody-edge")).toHaveCount(0);
  await r.locator(".cloth-need").tap();
  await expect(button(panel(r), "Amend need")).toBeVisible();
  await expect(panel(r)).not.toContainText("Possible matches");
  await r.goto(base + "/#/inventory");
  await expect(r.locator("main")).toContainText("unavailable to this account");
  await expect(r.locator(".lot-fold")).toHaveCount(0);
  await r.close();
  const pub = await browser.newPage({
    baseURL: base,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: "reduce",
  });
  await pub.goto("/");
  await pub.locator(".cloth-need").first().tap();
  await pub.locator(".source-link").first().tap();
  await expect(panel(pub)).toContainText("Deliver to");
  await expect(button(pub, "Claim pickup")).toHaveCount(0);
  await pub.keyboard.press("Escape");
  await launch(pub, "Inventory");
  await expect(pub.locator(".lot-fold")).toHaveCount(2);
  await expect(button(pub, "Correct available stock")).toHaveCount(0);
  await pub.close();
});

test("Closed and empty conditions, zero lots, long names, signed excess and bounded comparison", async ({
  browser,
}) => {
  const p = await account(browser, "coord", 390, 844);
  let count = 1;
  const name =
    "Shelter for families at the old municipal winter receiving hall near the station";
  await p.route("**/api/v1/board", async (r) => {
    const response = await r.fetch(),
      b: Board = await response.json();
    const n = b.needs[0];
    b.locations.find((l) => l.id === n.receivingSiteId)!.name = name;
    b.needs = Array.from({ length: count }, (_, i) => ({
      ...n,
      id: "q" + String(i).padStart(3, "0"),
      ...(i === 1
        ? { targetQty: 10, fulfilledQty: 12, reservedQty: 5, openBalance: -7 }
        : {}),
    }));
    b.suggestions = [];
    b.lots[0].end = b.now;
    b.lots.push({
      ...b.lots[1],
      id: "spent",
      availableQty: 0,
      writtenOffQty: 2,
      deliveredQty: 6,
    });
    await r.fulfill({ response, json: b });
  });
  const fields = p.locator(".cloth-need");
  await p.reload();
  await expect(fields).toHaveCount(1);
  await expect(p.locator(".origin")).toContainText(/20\s*blankets available/);
  await expect(p.locator(".origin")).toContainText("8 ready");
  await enter(fields.first());
  await expect(p.locator(".source-fan")).toContainText("No possible matches");
  await expect(p.locator(".source-thread")).toHaveCount(0);
  await snap(p, "long-390");
  await launch(p, "Inventory");
  await expect(p.locator(".lot-fold")).toHaveCount(3);
  await expect(button(p, "Correct available stock")).toHaveCount(2);
  const spent = p.locator(".lot-fold").filter({ hasText: "spent" });
  await expect(spent).toContainText(/Written off\s*2/);
  await expect(spent).toContainText(/Delivered\s*6/);
  await expect(p.locator(".lot-fold").first()).toContainText(
    "Collection window closed",
  );
  await p.getByRole("searchbox").fill("spent");
  await expect(p.locator(".book-caption")).toContainText(
    "0 available in results · 20 available across the drive",
  );
  await expect(spent).toBeVisible();
  await p.goto(base + "/");
  for (count of [0, 30, 500]) {
    await p.reload();
    await expect(p.locator(".origin")).toBeVisible();
    await expect(fields).toHaveCount(count);
    if (!count) {
      await expect(button(p, "Record need")).toBeVisible();
      continue;
    }
    await expect(fields.nth(1)).toContainText(
      "Above target by 7 · 5 active · 2 already received",
    );
    await expect(p.locator(".cloth-search")).toContainText(
      (count - 1) * 12 + " unassigned",
    );
    await fields.last().scrollIntoViewIfNeeded();
    await expect(fields.last()).toBeInViewport();
    await p.getByRole("searchbox").fill("q012");
    await expect(fields).toHaveCount(1);
    await expect(p.locator(".cloth-search")).toContainText(
      "1 of " + count + " requests",
    );
    await expect(p.locator(".stock-number")).toHaveText("20");
    await checkReflow(p, "filtered " + count);
  }
  await p.close();
});
