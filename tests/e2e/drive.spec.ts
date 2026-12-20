import { expect, test } from "@playwright/test";
import { writeFileSync, readFileSync } from "node:fs";
import { DeleteTableCommand } from "@aws-sdk/client-dynamodb";
import {
  account,
  atlasDepots,
  atlasSites,
  base,
  button,
  captures,
  enter,
  find,
  getBoard,
  issues,
  launch,
  panel,
  refresh,
  revise,
  scan,
  sign,
  snap,
  storedReports,
  submit,
  tabTo,
  checkReflow,
} from "./support";

function denyGraphics() {
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (
    this: HTMLCanvasElement,
    kind: string,
    options?: unknown,
  ) {
    if (kind.startsWith("webgl")) {
      document.documentElement.dataset.webglDenied = "yes";
      return null;
    }
    return Reflect.apply(get, this, [kind, options]);
  } as typeof get;
}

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
  const forbidden = await page.request.post("/api/v1/missions", {
    data: { lotId: "L1", needId: "A", quantity: 1, requirementsRevision: 1 },
    headers: { Origin: base, "Idempotency-Key": "public-attempt" },
  });
  expect(forbidden.status()).toBe(401);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.getByText(/read.only/i).first()).toBeVisible();
  await expect(page.getByText(/fictional|sample drive/i).first()).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await snap(page, "preview-390");
  await page.setViewportSize({ width: 1440, height: 900 });
  const row = atlasSites(page).filter({ hasText: "Site A" });
  await enter(row);
  await expect(page).toHaveURL(/#\/need\/A$/);
  const preview = page.locator(".match").first();
  await tabTo(page, preview);
  await page.keyboard.press("Enter");
  await expect(panel(page)).toContainText("North");
  await expect(button(page, "Claim pickup")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(preview).toBeFocused();
  const p = await account(browser, "coord");
  const b = await getBoard(p);
  expect(b.lots.reduce((sum, l) => sum + l.availableQty, 0)).toBe(20);
  expect(b.needs.reduce((sum, n) => sum + n.targetQty, 0)).toBe(32);
  expect(b.needs).toHaveLength(3);
  expect(b.missions).toHaveLength(0);
  expect(b.suggestions).toHaveLength(6);
  const work = atlasSites(p);
  const firstSite = work.filter({ hasText: "Site A" });
  const depots = atlasDepots(p);
  await expect(work).toHaveCount(3);
  await expect(depots).toHaveCount(2);
  await expect(p.getByRole("heading", { level: 1 })).toHaveText(
    /Delhi winter drive/i,
  );
  await expect(p.locator("aside")).toHaveCount(0);
  await expect(p.locator("main")).toContainText(/32\s+blankets requested/i);
  await expect(p.locator("main")).toContainText(/20\s+ready/i);
  await expect(p.locator("main")).toContainText(/6 possible matches/i);
  await expect(p.locator("main")).toContainText(
    /Live handoffs\s*0|0\s*live handoffs/i,
  );
  const viewports = [];
  for (const [width, height] of [
    [1440, 900],
    [1280, 800],
    [1024, 768],
    [768, 1024],
    [390, 844],
    [360, 800],
    [720, 450],
  ]) {
    await p.setViewportSize({ width, height });
    await snap(p, "board-" + width);
    // document overflow alone misses single letters wrapping inside flex items.
    const splitWords = await p.evaluate(() => {
      const results: string[] = [];
      for (const cell of document.querySelectorAll(
        ".atlas-anchor,.atlas-anchor *,button.wordmark,button.wordmark *",
      )) {
        for (const text of cell.childNodes) {
          if (text.nodeType !== Node.TEXT_NODE) continue;
          const range = document.createRange();
          for (const word of text.textContent!.matchAll(/\S+/g)) {
            range.setStart(text, word.index);
            range.setEnd(text, word.index + word[0].length);
            if (range.getClientRects().length > 1) results.push(word[0]);
          }
        }
      }
      return results;
    });
    expect.soft(splitWords, "Avoid splitting labels at " + width).toEqual([]);
    const rects = await work.evaluateAll((nodes) =>
      nodes.map((el) => {
        const { top, bottom } = el.getBoundingClientRect();
        return { top, bottom };
      }),
    );
    const firstNeedTop = Math.min(...rects.map((x) => x.top));
    const lastNeedBottom = Math.max(...rects.map((x) => x.bottom));
    viewports.push({ width, height, splitWords, firstNeedTop, lastNeedBottom });
    // All three destinations and both depots must be onscreen, enabled
    // and hit-testable. An overlapping label could otherwise hide an action.
    await expect(find(p)).toBeInViewport({ ratio: 1 });
    if (height >= 768) {
      for (const object of [...(await work.all()), ...(await depots.all())]) {
        await expect(object).toBeInViewport({ ratio: 1 });
        await expect(object).toBeEnabled();
        await object.click({ trial: true });
      }
    }
    if (width === 390) {
      const y = firstNeedTop;
      console.log("First need top at 390x844", y, "CSS px");
      expect(y).toBeLessThanOrEqual(400);
      await scan(p, "mobile Atlas");
    }
  }
  writeFileSync(
    captures + "/viewports.json",
    JSON.stringify(viewports, null, 2),
  );
  await launch(p, "Schematic");
  await expect(p.getByRole("heading", { name: /Schematic/i })).toBeVisible();
  await p.goBack();
  await expect(work).toHaveCount(3);
  await p.setViewportSize({ width: 1440, height: 900 });
  await scan(p, "board");
  expect(
    await p.evaluate(
      () => matchMedia("(prefers-reduced-motion: reduce)").matches,
    ),
  ).toBe(true);
  expect(
    await work.first().evaluate((el) => {
      const style = getComputedStyle(el);
      return [style.animationName, style.transitionDuration];
    }),
  ).toEqual(["none", "0s"]);
  await p.evaluate(() => {
    document.documentElement.style.zoom = "2";
  });
  await enter(firstSite);
  await enter(p.locator(".match").first());
  await expect(panel(p)).toBeVisible();
  await p.keyboard.press("Escape");
  await p.keyboard.press("Escape");
  await p.evaluate(() => {
    document.documentElement.style.zoom = "";
  });
  console.log("200% document zoom opens match. Also checked 720x450 reflow.");
  await enter(find(p));
  const search = panel(p).getByRole("searchbox");
  await search.fill("no matches");
  await expect(panel(p)).toContainText(/no (matches|results)|nothing found/i);
  await search.clear();
  await expect(button(panel(p), "Live handoffs")).toBeEnabled();
  await p.keyboard.press("Escape");
  await expect(find(p)).toBeFocused();
  await expect(work).toHaveCount(3);
  await enter(firstSite);
  await expect(p).toHaveURL(/#\/need\/A$/);
  await p.reload();
  await expect(panel(p)).toContainText("Site A");
  await p.goBack();
  await expect(work).toHaveCount(3);
  await enter(firstSite);
  const first = p.locator(".match").first();
  await enter(first);
  await expect(panel(p)).toBeVisible();
  await scan(p, "review");
  await p.keyboard.press("Escape");
  await expect(first).toBeFocused();
  await p.keyboard.press("Escape");
  await expect(firstSite).toBeFocused();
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
    captures + "/latency.json",
    JSON.stringify({ unit: "ms", ordered: latencies }),
  );
  await p.close();
});
test("Compact overview keeps full same-day and overnight windows beside a desktop scrollbar", async ({
  browser,
}) => {
  const p = await account(browser, "coord", 1024, 768);
  // Reserve the normal scrollbar gutter even when headless scrollbars
  // are hidden. All object controls must remain independently reachable.
  await p.addStyleTag({ content: "html { scrollbar-gutter: stable }" });
  const rows = p.locator(".coverage-row");
  const windows = rows.locator(".metadata > span:first-child");
  for (const overnight of [false, true]) {
    // Presentation-only date fixture. Never amend the shared test drive.
    await p.route("**/api/v1/board", async (route) => {
      const response = await route.fetch();
      const board: Awaited<ReturnType<typeof getBoard>> = await response.json();
      board.now = "2026-12-19T09:00:00.000Z";
      // Seeded location hours move with wall time. Anchor every permission
      // window to this board clock so readiness still exercises all gates.
      for (const location of board.locations) {
        location.start = "2026-12-19T08:00:00.000Z";
        location.end = "2026-12-19T23:00:00.000Z";
      }
      for (const lot of board.lots) {
        lot.start = "2026-12-19T08:00:00.000Z";
        lot.end = "2026-12-19T23:00:00.000Z";
      }
      for (const need of board.needs) {
        need.confirmedAt = board.now;
        need.start = "2026-12-19T08:00:00.000Z";
        need.end = need.validUntil = overnight
          ? "2026-12-19T23:00:00.000Z"
          : "2026-12-19T13:00:00.000Z";
      }
      await route.fulfill({ response, json: board });
    });
    await refresh(p);
    const label = overnight
      ? "19 Dec · 13:30 – 20 Dec · 04:30"
      : "13:30 – 19 Dec · 18:30";
    await expect(windows).toHaveText(Array(3).fill(label));
    await expect(p.locator("main")).toContainText(/20\s+ready/i);
    const fixture = overnight ? "overnight" : "same-day";
    await snap(p, "compact-1024-" + fixture);
    const objects = atlasSites(p);
    await expect(objects).toHaveCount(3);
    const geometry = await objects.evaluateAll((nodes) =>
      nodes.map((node) => {
        const { top, height, bottom } = node.getBoundingClientRect();
        return { top, height, bottom };
      }),
    );
    console.log("1024x768", fixture, JSON.stringify(geometry));
    expect(await p.evaluate(() => scrollY)).toBe(0);
    for (const destination of await objects.all()) {
      await expect(destination).toBeInViewport({ ratio: 1 });
      await destination.click({ trial: true });
    }
    await p.locator(".cloth").evaluate((el) => el.scrollIntoView());
    await expect(p.locator(".origin")).toBeInViewport({ ratio: 1 });
    for (const need of await rows.all()) {
      await expect(need).toBeInViewport({ ratio: 1 });
      await expect(need).toContainText("unassigned");
      await expect(need).toContainText("priority");
    }
    await snap(p, "cloth-1024-" + fixture);
    // Full dates remain available in the detailed reading order below
    // the scene, including every overnight endpoint.
    for (const window of await windows.all()) {
      await window.scrollIntoViewIfNeeded();
      await expect(window).toBeInViewport({ ratio: 1 });
      expect(
        await window.evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true);
    }
    await p.evaluate(() => scrollTo(0, 0));
    await p.unroute("**/api/v1/board");
  }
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
  for (const p of [v1, v2]) {
    const overview = await getBoard(p);
    const selected = p.locator(".match:visible").first();
    await expect(selected).toContainText("North");
    await expect(selected).toContainText("Site A");
    const originalSelection = (await selected.textContent())!;
    if (p === v1) await enter(button(p, "Next match"));
    else await button(p, "Next match").tap();
    await expect(selected).not.toHaveText(originalSelection);
    await enter(button(p, "Previous match"));
    await expect(selected).toHaveText(originalSelection);
    expect((await getBoard(p)).missions).toEqual(overview.missions);
    if (p === v1) {
      await enter(selected);
    } else {
      const bundle = p.locator('button.atlas-anchor[data-slot="Bundle"]');
      await expect(bundle).toContainText("12 blankets");
      await bundle.tap();
    }
    await expect(panel(p)).toContainText("North");
    await expect(panel(p)).toContainText("Site A");
  }
  await tabTo(v1, button(v1, "Claim pickup"));
  await scan(v1, "claim");
  await snap(v1, "claim-390");
  const claims = await Promise.all(
    [v1, v2].map(async (p) => {
      const reply = p.waitForResponse(
        (r) => r.url().endsWith("/missions") && r.request().method() === "POST",
      );
      await enter(button(p, "Claim pickup"));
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
  // A new tab and a direct mission URL must go straight to custody even
  // when cinematic motion is permitted and this tab has never entered.
  const direct = await v.context().newPage();
  await direct.emulateMedia({ reducedMotion: "no-preference" });
  await direct.goto(base);
  await expect(button(direct, "Confirm collection")).toBeEnabled();
  await expect(direct.getByRole("button", { name: /Skip intro/i })).toHaveCount(
    0,
  );
  const active = (await getBoard(v)).session.activeMissionId;
  expect(active).toBeTruthy();
  await direct.goto(base + "/#/mission/" + active);
  await direct.reload();
  await expect(panel(direct)).toContainText("Site A");
  await expect(direct.getByRole("button", { name: /Skip intro/i })).toHaveCount(
    0,
  );
  await direct.close();
  const keys: string[] = [];
  const pickups: object[] = [];
  await v.route("**/pickup", async (route) => {
    keys.push(route.request().headers()["idempotency-key"]);
    pickups.push(route.request().postDataJSON());
    if (keys.length === 1) {
      expect((await route.fetch()).status()).toBe(200);
      await route.abort("failed");
    } else await route.continue();
  });
  await enter(button(v, "Confirm collection"));
  await expect(
    v.getByRole("status").filter({ hasText: /Outcome unknown/ }),
  ).toBeVisible();
  await expect(button(v, "Check and retry safely")).toBeInViewport({
    ratio: 1,
  });
  await snap(v, "unknown-390");
  expect((await getBoard(c)).lots[0].inTransitQty).toBe(12);
  await v.emulateMedia({ reducedMotion: "no-preference" });
  await v.addInitScript(denyGraphics);
  await v.reload();
  await expect(v.locator(".atlas-stage")).toHaveAttribute(
    "data-graphics",
    "flat",
  );
  await expect(button(v, "Check and retry safely")).toBeVisible();
  await expect(v.getByRole("button", { name: /Skip intro/i })).toHaveCount(0);
  expect(keys.length).toBe(1);
  await enter(button(v, "Check and retry safely"));
  await expect(button(v, "Report delivery")).toBeEnabled();
  expect(keys.length).toBe(2);
  expect(keys[0]).toBeTruthy();
  expect(keys[0]).toBe(keys[1]);
  expect(pickups[1]).toEqual(pickups[0]);
  console.log(
    "Pickup HTTP response dropped after 200, retry same key",
    keys[0] === keys[1],
  );
  const before = await getBoard(c),
    holder = before.missions[0].volunteerName;
  expect(before.missions[0]).toMatchObject({
    state: "IN_TRANSIT",
    currentNeedId: "A",
    quantity: 12,
  });
  await launch(a, "Needs");
  await refresh(a);
  await enter(button(a, "Amend need"));
  await a.getByLabel("Target quantity").fill("0");
  await a.getByLabel("Reason").fill("Receiving room closed");
  await enter(button(a, "Review changes"));
  await expect(panel(a)).toContainText(/Requested blankets/i);
  await expect(panel(a)).toContainText(holder);
  await expect(panel(a)).toContainText(/12\s*(?:→|to)\s*0/);
  await expect(panel(a)).toContainText(/collected|with volunteer|custody/i);
  expect((await getBoard(c)).needs[0].targetQty).toBe(12);
  await snap(a, "impact-1440");
  await enter(button(a, "Confirm changes"));
  await expect(a.getByRole("dialog")).toHaveCount(0);
  await refresh(c);
  const review = c.getByRole("button", { name: /Review destination/i }).first();
  await c.setViewportSize({ width: 390, height: 844 });
  await expect(review).toBeInViewport();
  await snap(c, "decision-390");
  await c.setViewportSize({ width: 1440, height: 900 });
  await enter(review);
  await expect(c).toHaveURL(
    new RegExp("#/mission/" + before.missions[0].id + "$"),
  );
  const link = c.url();
  await c.reload();
  await expect(panel(c)).toContainText(holder);
  await expect(panel(c)).toContainText("Site A");
  const currentCustody = await getBoard(c);
  const trace = panel(c).getByRole("slider", { name: "Inspect custody" });
  await trace.press("Home");
  await expect(trace).toHaveValue("0");
  await expect(panel(c)).toContainText("Inspecting history · Reserved");
  await expect(panel(c)).toContainText("Site A");
  await expect(panel(c)).toContainText(holder);
  await trace.press("End");
  await expect(trace).not.toHaveValue("0");
  await expect(panel(c)).toContainText("Current · Collected");
  expect((await getBoard(c)).missions).toEqual(currentCustody.missions);
  await loser.goto(link);
  await expect(loser.locator("body")).toContainText(
    /unavailable|access|not available|no longer/i,
  );
  expect(
    (
      await loser.request.get("/api/v1/missions/" + before.missions[0].id)
    ).status(),
  ).toBe(404);
  await enter(button(c, "Propose destination"));
  const target = panel(c).getByRole("radio", { name: /Site B/ });
  await expect(panel(c)).toContainText(/8/);
  await expect(panel(c).getByRole("radio", { name: /Site C/ })).toBeDisabled();
  await target.press("Space");
  await c.getByLabel("Reason").fill("Site A has closed its receiving room.");
  const contextBox = panel(c).locator(".handoff-context");
  await expect(contextBox).toContainText("Held by " + holder);
  await expect(contextBox).toContainText(/12\s*→\s*0/);
  for (const [width, height] of [
    [1024, 768],
    [1280, 800],
    [1440, 900],
  ]) {
    await c.setViewportSize({ width, height });
    await expect(contextBox).toBeInViewport({ ratio: 1 });
    await expect(button(c, "Review proposal")).toBeInViewport({ ratio: 1 });
    expect((await contextBox.boundingBox())!.x).toBeLessThan(
      (await target.boundingBox())!.x,
    );
    await checkReflow(c, "recovery " + width);
  }
  await scan(c, "destination recovery");
  await snap(c, "recovery-1440");
  await enter(button(c, "Review proposal"));
  await expect(panel(c)).toContainText("Site A");
  await expect(panel(c)).toContainText("Site B");
  await expect(panel(c)).toContainText(holder);
  await expect(panel(c)).toContainText(/accept/i);
  await expect(contextBox).toBeInViewport({ ratio: 1 });
  await expect(button(c, "Send proposal")).toBeInViewport({ ratio: 1 });
  await expect(
    panel(c).getByRole("heading", { name: "Compare destinations" }),
  ).toBeFocused();
  await snap(c, "proposal-review-1440");
  await enter(button(c, "Send proposal"));
  await expect(panel(c)).toHaveCount(0);
  const proposal = await getBoard(c);
  expect(proposal.missions[0]).toMatchObject({
    currentNeedId: "A",
    proposal: { needId: "B" },
  });
  expect(proposal.lots).toEqual(before.lots);
  expect(proposal.needs[0]).toMatchObject({
    start: before.needs[0].start,
    end: before.needs[0].end,
    validUntil: before.needs[0].validUntil,
    targetQty: 0,
    inTransitQty: 12,
    openBalance: -12,
  });
  expect(proposal.needs[1]).toEqual(before.needs[1]);
  await refresh(v);
  await expect(button(v, "Accept destination")).toBeVisible();
  await expect(v.locator("main")).toContainText(
    /Accepted destination\s*Site A/i,
  );
  await expect(v.locator("main")).toContainText("Site B");
  const proposedBranch = button(v, "Proposed · Site B");
  const acceptedBranch = button(v, "Accepted · Site A");
  await expect(acceptedBranch).toHaveAttribute("aria-pressed", "true");
  await enter(proposedBranch);
  await expect(proposedBranch).toHaveAttribute("aria-pressed", "true");
  await expect(acceptedBranch).toHaveAttribute("aria-pressed", "false");
  await expect(v.locator(".fork")).toContainText(
    "12 requested · 0 committed · 0 received",
  );
  await expect(v.locator("main")).toContainText(
    /Accepted destination\s*Site A/i,
  );
  await enter(acceptedBranch);
  await expect(acceptedBranch).toHaveAttribute("aria-pressed", "true");
  await expect(v.locator(".fork")).toContainText(
    "0 requested · 12 committed · 0 received",
  );
  const inspected = await getBoard(c);
  expect(inspected.missions).toEqual(proposal.missions);
  expect(inspected.needs).toEqual(proposal.needs);
  expect(inspected.lots).toEqual(proposal.lots);
  await button(v, "Accept destination").evaluate((el) =>
    el.scrollIntoView({ block: "end" }),
  );
  await snap(v, "proposal-390");
  await enter(button(v, "Accept destination"));
  await expect(button(v, "Accept destination")).toHaveCount(0);
  const move = await getBoard(c);
  expect((await getBoard(a)).missions).toEqual([]);
  expect(move.missions[0]).toMatchObject({
    state: "IN_TRANSIT",
    currentNeedId: "B",
  });
  expect(
    (await a.request.get("/api/v1/missions/" + move.missions[0].id)).status(),
  ).toBe(404);
  await refresh(a);
  await expect(a.locator(".atlas-anchor[data-slot=Bundle]")).toHaveCount(0);
  await expect(a.locator("main")).not.toContainText(holder);
  await expect(a.locator("main")).not.toContainText("Site B");
  expect(move.needs.map((x) => x.inTransitQty)).toEqual([0, 12, 0]);
  expect(move.lots[0].inTransitQty).toBe(12);
  await v.setViewportSize({ width: 360, height: 800 });
  await v.evaluate(() => window.scrollTo(0, 0));
  await expect(button(v, "Report delivery")).toBeInViewport();
  const targetHeight = (await button(v, "Report delivery").boundingBox())!
    .height;
  console.log("Report delivery target height at 360px", targetHeight);
  expect(targetHeight).toBeGreaterThanOrEqual(44);
  await snap(v, "mission-360");
  await v.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await v.context().setOffline(true);
  await enter(button(v, "Report delivery"));
  await expect(v.getByText("Saved on this device")).toBeVisible();
  await expect(v.getByText(/Pending sync/)).toBeVisible();
  await expect(v.locator(".atlas-stage")).toHaveAttribute(
    "data-final-stitch",
    "0",
  );
  const captured = (await storedReports(v))[0];
  // Record every rendered heading, including transient failures between
  // the failed network request and the asynchronous IndexedDB result.
  await v.addInitScript(() => {
    new MutationObserver(() => {
      if (
        document.querySelector("h1")?.textContent === "The drive is unavailable"
      )
        document.documentElement.dataset.unavailable = "yes";
    }).observe(document, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  });
  await v.reload();
  await expect(v.getByText("Saved on this device")).toBeVisible();
  await expect(v.locator(".atlas-stage")).toHaveAttribute(
    "data-graphics",
    "flat",
  );
  await expect(v.getByRole("button", { name: /Skip intro/i })).toHaveCount(0);
  await expect(
    v.locator(".thread").getByText("Site B", { exact: true }).first(),
  ).toBeVisible();
  await expect(v.locator(".thread .status")).toHaveText("Sync pending");
  await expect(v.locator(".thread")).not.toContainText("Held by");
  await expect(v.locator(".thread")).toContainText(
    "Site B still needs to confirm receipt",
  );
  expect(await v.locator("html").getAttribute("data-unavailable")).toBeNull();
  console.log(
    "Offline reload restored the assignment without a transient unavailable screen.",
  );
  await snap(v, "offline-360");
  const pending = await storedReports(v);
  expect(pending).toHaveLength(1);
  expect(pending[0]).toMatchObject({
    key: captured.key,
    body: captured.body,
    actor: captured.actor,
  });
  expect(pending[0].path).toEqual(
    "missions/" + move.missions[0].id + "/delivery-reports",
  );
  expect(pending[0].actor).toBe(
    "demo/" + (claims[0] === 200 ? "volA" : "volB"),
  );
  expect(pending[0].body.needId).toBe("B");
  const context = v.context();
  await v.close();
  await context.setOffline(false);
  const switched = await context.newPage();
  await switched.setViewportSize({ width: 390, height: 844 });
  const reports: string[] = [];
  const payloads: object[] = [];
  switched.on("request", (r) => {
    if (r.url().endsWith("delivery-reports")) {
      reports.push(r.headers()["idempotency-key"]);
      payloads.push(r.postDataJSON());
    }
  });
  await sign(switched, claims[0] === 200 ? "volB" : "volA");
  await expect(switched.getByText("Saved on this device")).toHaveCount(0);
  await refresh(switched);
  expect(reports).toHaveLength(0);
  expect((await storedReports(switched))[0]).toMatchObject({
    key: captured.key,
    actor: captured.actor,
    body: captured.body,
  });
  await sign(switched, claims[0] === 200 ? "volA" : "volB");
  await expect(switched.getByText(/Report received/).first()).toBeVisible();
  expect(reports).toEqual([pending[0].key]);
  expect(payloads).toEqual([captured.body]);
  console.log("Original report replayed once after account switch");
  await expect.poll(async () => await storedReports(switched)).toHaveLength(0);
  const evidence = await getBoard(switched);
  expect(evidence.missions[0]).toMatchObject({
    state: "DELIVERY_REPORTED",
    currentNeedId: "B",
  });
  expect(evidence.session.activeMissionId).toBe(move.missions[0].id);
  expect(evidence.needs.find((n) => n.id === "B")!.fulfilledQty).toBe(0);
  await expect(switched.locator("body")).toContainText(
    /awaiting receipt|waiting for.+confirm/i,
  );
  await snap(switched, "reported-390");
  await scan(switched, "reported delivery");
  const unsent = "Please double-check the count with the receiving team.";
  await enter(button(switched, "Report a problem"));
  const pendingNote = switched.getByLabel("Reason");
  await pendingNote.fill(unsent);
  await expect(button(switched, "Record incident")).toBeEnabled();
  await refresh(site);
  const arrival = site.locator(".mission-card").first();
  await expect(arrival).toContainText(holder);
  await expect(arrival).toContainText("12");
  await enter(button(site, "Review arrival"));
  await enter(button(site, "Confirm receipt"));
  const check = panel(site).getByRole("checkbox");
  await tabTo(site, check);
  await site.keyboard.press("Space");
  await expect(check).toBeChecked();
  await snap(site, "receipt-1440");
  await scan(site, "receipt");
  const stage = site.locator(".atlas-stage");
  await expect(stage).toHaveAttribute("data-final-stitch", "0");
  const response = site.waitForResponse((r) => r.url().endsWith("/receipts"));
  // Keep the command in flight to prove that submitting does not close
  // the stitch. The released request must still reach the local API.
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  await site.route(
    "**/receipts",
    async (route) => {
      await waiting;
      await route.continue();
    },
    { times: 1 },
  );
  const submitted = site.waitForRequest((r) => r.url().endsWith("/receipts"));
  await tabTo(site, button(site, "Confirm receipt"));
  try {
    await site.keyboard.press("Enter");
    await submitted;
    await expect(stage).toHaveAttribute("data-final-stitch", "0");
    expect((await getBoard(c)).needs[1].fulfilledQty).toBe(0);
  } finally {
    release();
  }
  const received = await response;
  expect(received.status()).toBe(200);
  await expect(stage).toHaveAttribute("data-final-stitch", "1");
  await snap(site, "final-stitch-1440");
  const replay = await site.request.post(received.url(), {
    headers: {
      Origin: base,
      "Idempotency-Key": received.request().headers()["idempotency-key"],
    },
    data: received.request().postDataJSON(),
  });
  expect(await replay.json()).toEqual(await received.json());
  await refresh(site);
  await expect(stage).toHaveAttribute("data-final-stitch", "1");
  await site.reload();
  await expect(stage).toHaveAttribute("data-final-stitch", "0");
  console.log(
    "One receipt stitch. Same-key replay and refresh did not repeat it. Reload started at zero.",
  );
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
  await refresh(switched);
  await expect(switched.locator("main")).toContainText(
    /Receipt confirmed|Confirmed received/i,
  );
  await expect(pendingNote).toHaveValue(unsent);
  await expect(button(switched, "Record incident")).toBeDisabled();
  await button(switched, "Discard and go back").scrollIntoViewIfNeeded();
  await snap(switched, "draft-390");
  await enter(button(switched, "Discard and go back"));
  await expect(
    switched.getByText("Available pickups", { exact: true }),
  ).toBeVisible();
  await expect(
    switched.getByRole("heading", { name: "Choose a bundle" }),
  ).toBeVisible();
  expect((await getBoard(c)).incidents).toEqual([]);
  console.log(
    "Volunteer draft survived receipt from another actor. Stale submission blocked until explicitly discarded.",
  );
  await snap(switched, "confirmed-390");
  await refresh(c);
  await launch(c, "Activity");
  await expect(panel(c)).toContainText("confirmed receipt of 12 blankets");
  await expect(panel(c)).not.toContainText(
    "The volunteer must accept before the destination changes",
  );
  await snap(c, "activity-1440");
  await scan(c, "history");
  expect(issues).toEqual([]);
  await Promise.all([c, a, loser, site, switched].map((x) => x.close()));
});

test("Cross-tab outbox, auth failure, mismatch and coordinator full return", async ({
  browser,
  page,
}) => {
  const p = await account(browser, "volA", 390, 844),
    c = await account(browser, "coord");
  await enter(button(p, "All matches"));
  await panel(p)
    .locator(".match:visible")
    .filter({ hasText: "Site C" })
    .first()
    .click();
  await button(p, "Claim pickup").click();
  await button(p, "Confirm collection").click();
  await expect(button(p, "Report delivery")).toBeEnabled();
  const original = (await getBoard(p)).session.activeMissionId!;
  // An observed denial must remove even an otherwise usable collected
  // assignment from this tab. A network failure alone is different.
  const privateTab = await account(browser, "volA", 390, 844);
  await privateTab.evaluate(() =>
    navigator.serviceWorker.ready.then(() => true),
  );
  await expect(button(privateTab, "Report delivery")).toBeEnabled();
  await privateTab.reload();
  await expect(button(privateTab, "Report delivery")).toBeEnabled();
  const logoutTab = await privateTab.context().newPage();
  await sign(logoutTab, "");
  await privateTab.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(
    privateTab.getByRole("heading", { name: "Sign in to continue" }),
  ).toBeVisible();
  await privateTab.context().setOffline(true);
  await privateTab.reload();
  await expect(
    privateTab.getByRole("heading", { name: "The drive is unavailable" }),
  ).toBeVisible();
  await expect(privateTab.locator("body")).not.toContainText("Site C");
  await expect(button(privateTab, "Report delivery")).toHaveCount(0);
  await privateTab.context().close();
  console.log(
    "After a real 401 the volunteer tab could no longer reopen its prior assignment offline.",
  );
  // Fail writes only. The live board and IndexedDB reads remain available.
  const quota = await account(browser, "volA", 390, 844);
  let attempted = 0;
  quota.on("request", (r) => {
    if (r.url().endsWith("/delivery-reports")) attempted++;
  });
  await quota.addInitScript(() => {
    const { put, add } = IDBObjectStore.prototype;
    function fail(): never {
      throw new DOMException("Device storage is full", "QuotaExceededError");
    }
    IDBObjectStore.prototype.put = function (...args) {
      return this.name === "instructions" || this.name === "reports"
        ? fail()
        : put.apply(this, args);
    };
    IDBObjectStore.prototype.add = function (...args) {
      return this.name === "reports" ? fail() : add.apply(this, args);
    };
  });
  await quota.reload();
  await expect(quota.locator("main")).toContainText("Site C");
  expect((await getBoard(quota)).session.activeMissionId).toBe(original);
  await expect(
    quota.getByText(/Offline instructions unavailable/),
  ).toBeVisible();
  await enter(button(quota, "Report delivery"));
  await expect(quota.getByText(/Could not save this report/)).toBeVisible();
  expect(await storedReports(quota)).toEqual([]);
  expect(attempted).toBe(0);
  await expect(quota.getByText("Saved on this device")).toHaveCount(0);
  await quota.close();

  const other = await p.context().newPage();
  await other.goto(base);
  await expect(button(other, "Report delivery")).toBeEnabled();
  await p.context().setOffline(true);
  await button(p, "Report delivery").click();
  await expect(p.getByText("Saved on this device")).toBeVisible();
  await expect(p.getByText(/Pending sync/)).toBeVisible();
  const [row] = await storedReports(p);
  expect(row.body.needId).toBe("C");
  await button(other, "Report delivery").click();
  await expect(other.getByText(/Another report is pending/)).toBeVisible();
  expect(await storedReports(other)).toEqual([row]);
  await other.close();
  const attempts: string[] = [];
  p.on("request", (r) => {
    if (r.url().endsWith("/delivery-reports"))
      attempts.push(r.headers()["idempotency-key"]);
  });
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
  await refresh(p);
  expect(attempts).toEqual([row.key]);
  expect((await storedReports(p))[0]).toMatchObject({
    key: row.key,
    sync: { state: "auth" },
  });
  await p.unroute("**/delivery-reports");
  await p.reload();
  await expect(
    p.getByText("Awaiting receipt", { exact: true }).first(),
  ).toBeVisible();
  expect(attempts).toEqual([row.key, row.key]);
  await expect.poll(() => storedReports(p)).toEqual([]);
  await refresh(c);
  await launch(c, "Live handoffs");
  const mission = c.locator(".mission-card").filter({ hasText: "Site C" });
  await expect(mission).toContainText("Awaiting receipt");
  await enter(mission);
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
  const first = unsettled.incidents[0];
  expect(first).toMatchObject({
    status: "OPEN",
    quantity: 8,
    actualQty: 5,
    missionId: original,
  });
  expect(first.evidence).toBeUndefined();
  const second = "Six loose blankets counted at the collection point";
  const version = unsettled.missions.find((x) => x.id === original)!.version;
  await submit(
    c,
    "incidents/" + first.id + "/dispositions",
    {
      version: first.version,
      missionVersion: version,
      evidenceId: "unconfirmed",
      reason: "No evidence yet",
    },
    "POST",
    409,
  );
  await submit(p, "missions/" + original + "/incidents", {
    version,
    actualQty: 6,
    reason: second,
  });
  await refresh(c);
  await enter(c.getByRole("button", { name: /drive overview/i }));
  await expect(
    c.locator("button.decision").filter({ hasText: /2 open incidents/i }),
  ).toHaveCount(1);
  await expect(
    c.locator(".signal").getByRole("button", { name: /2 open incidents/i }),
  ).toBeVisible();
  await expect(c.locator("button.atlas-anchor[data-slot=Knot]")).toBeVisible();
  await launch(c, "Exceptions");
  const statements = c.locator(".incident-row");
  await expect(statements).toHaveCount(2);
  await expect(statements.filter({ hasText: first.reason })).toBeVisible();
  await expect(statements.filter({ hasText: second })).toBeVisible();
  await launch(c, "Live handoffs");
  await expect(mission).toContainText("Custody awaiting reconciliation");
  await enter(mission);
  await button(c, "Confirm full return").click();
  await c.getByLabel("Reason").fill("Recounted all eight at West");
  await c.getByRole("checkbox").check();
  await button(c, "Confirm full return").click();
  await expect(c.getByRole("dialog")).toHaveCount(0);
  const after = await getBoard(c);
  expect(after.lots[1].availableQty).toBe(8);
  expect(after.lots[1].receivedQty).toBe(8);
  expect(after.needs[2].openBalance).toBe(8);
  expect(after.incidents).toHaveLength(2);
  for (const i of after.incidents)
    expect(i).toMatchObject({
      status: "OPEN",
      evidence: { command: "returns", quantity: 8 },
    });
  await launch(c, "Exceptions");
  await enter(statements.filter({ hasText: first.reason }));
  await expect(c).toHaveURL(base + "/#/incident/" + first.id);
  await c.reload();
  await expect(panel(c)).toContainText(first.reason);
  await expect(panel(c)).toContainText(
    /returned|return confirmed|full return/i,
  );
  await snap(c, "incident-1440");
  await scan(c, "incident review");
  const link = c.url();
  for (const visitor of [p, page]) {
    await visitor.goto(link);
    await expect(visitor.locator("body")).toContainText(
      /unavailable|access|not available|no longer/i,
    );
    const detail = await visitor.request.get("/api/v1/incidents/" + first.id);
    expect([401, 403, 404]).toContain(detail.status());
    expect(await detail.text()).not.toContain(first.reason);
    await expect(visitor.locator("body")).not.toContainText(first.reason);
  }
  const reason = "Recount and return confirmed at West";
  await c.getByLabel("Review explanation").fill(reason);
  await enter(button(c, "Resolve with evidence"));
  await expect
    .poll(
      async () =>
        (await getBoard(c)).incidents.find((i) => i.id === first.id)?.status,
    )
    .toBe("RESOLVED");
  const resolved = await getBoard(c);
  expect(resolved.incidents.find((i) => i.id === first.id)).toMatchObject({
    reason: first.reason,
    review: { reason },
  });
  expect(resolved.incidents.find((i) => i.id !== first.id)).toMatchObject({
    reason: second,
    status: "OPEN",
  });
  expect(resolved.lots).toEqual(after.lots);
  expect(resolved.needs).toEqual(after.needs);
  expect(
    resolved.missions.map((m) => [m.id, m.state, m.currentNeedId, m.quantity]),
  ).toEqual(
    after.missions.map((m) => [m.id, m.state, m.currentNeedId, m.quantity]),
  );
  expect((await getBoard(p)).session.activeMissionId).toBeUndefined();
  console.log(
    "Quota prevented unsaved dispatch. Two statements retained, one resolved against a full return. All physical counters unchanged by disposition.",
  );
  console.log(
    "Two offline tabs retained one report through 401. Mismatch left 8 in transit. Full return restored 8 available.",
  );
  await p.close();
  await c.close();
});
test("Service failure preserves input, same-key recovery, locations, adjustments, need form and graphics fallback", async ({
  browser,
}) => {
  const p = await account(browser, "coord", 360, 800);
  await find(p).tap();
  await button(p, "Record stock").click();
  await button(p, "Add collection point").click();
  await p
    .getByLabel("Name")
    .fill(
      "A very long fictional name for another collection point near the metro station",
    );
  // Simulate the reduced space above the keyboard. No native IME runs in headless Chromium.
  await p.setViewportSize({ width: 360, height: 430 });
  await p.getByLabel("Name").scrollIntoViewIfNeeded();
  await checkReflow(p, "touch input at 360x430");
  await expect(p.getByLabel("Name")).toBeFocused();
  await expect(p.getByLabel("Name")).toBeInViewport();
  await enter(button(p, "Save location"));
  await p.setViewportSize({ width: 360, height: 800 });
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
  await launch(p, "Inventory");
  await expect(p.locator(".record")).toHaveCount(3);
  await snap(p, "inventory-360");
  await button(p, "Correct available stock").first().click();
  await p.getByLabel("Write off from available").fill("1");
  const longReason = "Inspection damage. ".repeat(15).trim();
  await p.getByLabel("Reason").fill(longReason);
  await expect(p.getByLabel("Reason")).toHaveValue(longReason);
  await p
    .addStyleTag({
      content:
        "body,button,textarea,input,select,small,label {font-size:125% !important}",
    })
    .then(async (tag) => {
      await checkReflow(p, "enlarged form and long reason");
      await button(p, "Write off available stock").scrollIntoViewIfNeeded();
      await expect(button(p, "Write off available stock")).toBeInViewport();
      await tag.evaluate((el) => el.parentNode!.removeChild(el));
    });
  await button(p, "Write off available stock").click();
  await expect(p.getByRole("dialog")).toHaveCount(0);
  const stock = await getBoard(p);
  expect(stock.lots.reduce((a: number, x: any) => a + x.writtenOffQty, 0)).toBe(
    1,
  );
  await launch(p, "Needs");
  await launch(p, "Record need");
  await button(p, "Add receiving site").click();
  await p.getByLabel("Name").fill("Sample east");
  await button(p, "Save location").click();
  await p.getByLabel("Target quantity").fill("2");
  await button(p, "Confirm need").click();
  await expect(p.getByRole("dialog")).toHaveCount(0);
  expect((await getBoard(p)).needs).toHaveLength(4);
  await expect(p.locator("main")).toContainText("Sample east");
  await snap(p, "needs-360");
  await p.setViewportSize({ width: 1280, height: 800 });
  // Deny the optional WebGL2 renderer. API data and object controls must
  // remain usable in the flat artwork. Do not hide the failure with motion preferences.
  await p.emulateMedia({ reducedMotion: "no-preference" });
  await p.addInitScript(denyGraphics);
  await p.reload();
  await launch(p, "Schematic");
  await expect(p.getByRole("heading", { name: /Schematic/i })).toBeVisible();
  await expect(p.locator("main")).toContainText("Sample east");
  await p.getByRole("button", { name: /drive overview/i }).click();
  await expect(p.locator("html")).toHaveAttribute("data-webgl-denied", "yes");
  await expect(p.locator(".atlas-stage")).toHaveAttribute(
    "data-graphics",
    "flat",
  );
  await snap(p, "fallback-1280");
  await enter(p.locator(".coverage-row").filter({ hasText: "Site C" }));
  await enter(p.locator(".match").first());
  await expect(p.getByText("Deliver to", { exact: true })).toBeVisible();
  console.log(
    "503 preserved quantity. Same key recovered. Added two location types, stock and demand. Form and task list work with WebGL2 blocked.",
  );
  await p.close();
});
test("Storage failure gates unsafe claims and corrupt actions survive for review while live reads continue", async ({
  browser,
}) => {
  const p = await account(browser, "volA", 390, 844);
  const commands: string[] = [];
  p.on("request", (r) => {
    if (r.method() === "POST" && r.url().includes("/api/v1/"))
      commands.push(r.url());
  });
  const real = await getBoard(p);
  expect(real.suggestions.length).toBeGreaterThan(0);
  const first = p.locator(".match").first();
  const faults: {
    mode: string;
    status: number;
    warning: string;
    claimEnabled: boolean;
  }[] = [];
  const check = async (message?: RegExp, blocked = true) => {
    const reply = p.waitForResponse(
      (r) => r.url().endsWith("/board") && r.request().method() === "GET",
    );
    await p.reload();
    await expect(first).toBeVisible();
    const status = (await reply).status();
    expect(status).toBe(200);
    if (message) await expect(p.getByText(message).first()).toBeVisible();
    const warning = (await p.getByRole("status").allInnerTexts()).join(" ");
    expect(warning).not.toContain("Offline or service unavailable");
    await enter(first);
    await expect(panel(p)).toContainText(/blankets/);
    const claim = button(p, "Claim pickup");
    if (blocked) await expect(claim).toBeDisabled();
    else await expect(claim).toBeEnabled();
    faults.push({
      mode: await p.evaluate(
        () => localStorage.getItem("testFailure") || "recovery",
      ),
      status,
      warning,
      claimEnabled: await claim.isEnabled(),
    });
    await p.keyboard.press("Escape");
    await expect(panel(p)).toHaveCount(0);
    expect(commands).toEqual([]);
  };
  // Inject faults in this tab only. Every server read uses the running API.
  await p.addInitScript(() => {
    const mode = localStorage.getItem("testFailure");
    if (mode === "idb")
      IDBFactory.prototype.open = () => {
        throw new DOMException("Blocked", "SecurityError");
      };
    if (mode === "delete") {
      const original = IDBObjectStore.prototype.delete;
      IDBObjectStore.prototype.delete = function (key) {
        if (this.name === "instructions")
          throw new DOMException("Blocked", "SecurityError");
        return original.call(this, key);
      };
    }
    if (mode === "session")
      Object.defineProperty(window, "sessionStorage", {
        get() {
          throw new DOMException("Blocked", "SecurityError");
        },
      });
    if (mode === "quota") {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) {
        if (k.startsWith("pending/"))
          throw new DOMException("Full", "QuotaExceededError");
        original.call(this, k, v);
      };
    }
  });
  const mode = async (name: string) =>
    p.evaluate((value) => localStorage.setItem("testFailure", value), name);
  await mode("idb");
  await check(/Device storage unavailable/);
  await mode("delete");
  await check(/Offline instructions unavailable/, false);
  await mode("session");
  await check(/Session storage unavailable/);
  await mode("quota");
  await check(undefined, false);
  await enter(first);
  await enter(button(p, "Claim pickup"));
  await expect(
    p.getByText(/Session storage unavailable/).first(),
  ).toBeVisible();
  expect(commands).toEqual([]);
  await expect(button(p, "Claim pickup")).toBeDisabled();
  faults.push({
    ...faults.at(-1)!,
    mode: "quota-at-write",
    claimEnabled: await button(p, "Claim pickup").isEnabled(),
    warning: (await p.getByRole("status").allInnerTexts()).join(" "),
  });
  await mode("malformed-pending");
  await p.reload(); // Remove the sessionStorage fault before seeding corrupt bytes.
  await p.evaluate(() =>
    sessionStorage.setItem("pending/demo/volA", "{bad-json"),
  );
  await check(/Saved action needs review/);
  expect(
    await p.evaluate(() => sessionStorage.getItem("pending/demo/volA")),
  ).toBe("{bad-json");
  await enter(button(p, "Review saved action"));
  await enter(button(p, "Keep record"));
  await enter(button(p, "Review saved action"));
  await enter(button(p, "I checked activity · Set aside"));
  await expect(p.getByText(/set aside for manual review/i)).toBeVisible();
  expect(
    await p.evaluate(() =>
      Object.keys(sessionStorage)
        .filter((k) => k.startsWith("quarantine/demo/volA/"))
        .map((k) => sessionStorage.getItem(k)),
    ),
  ).toEqual(["{bad-json"]);
  const bad = {
    format: 1,
    actor: "demo/volA",
    key: "corrupt",
    created: Date.now(),
    path: "missions",
    command: "delivery-reports",
    body: { version: 1, needId: "C", reportedAt: new Date().toISOString() },
  };
  await mode("invalid-report-path");
  await storedReports(p, bad);
  await check(/Saved action needs review/);
  expect(await storedReports(p)).toEqual([bad]);
  expect((await getBoard(p)).missions).toEqual(real.missions);
  await enter(button(p, "Review saved action"));
  await enter(button(p, "I checked activity · Set aside"));
  await expect(p.getByText(/set aside for manual review/i)).toBeVisible();
  await mode("recovered");
  await check(undefined, false);
  writeFileSync(captures + "/faults.json", JSON.stringify(faults, null, 2));
  expect(await storedReports(p)).toEqual([bad]);
  expect(issues).toEqual([]);
  console.log(
    "Denied IDB open and session access. Failed only at pending write. Invalid JSON and mismatched report path retained for review. No command sent.",
  );
  await p.close();
});

test("Drafts survive polls and explicit review. Shared lot, excess and a real acceptance conflict", async ({
  browser,
  page,
}) => {
  const [c, b, x, y] = await Promise.all([
    account(browser, "coord"),
    account(browser, "siteB"),
    account(browser, "volA"),
    account(browser, "volB"),
  ]);
  await launch(b, "Needs");
  await enter(button(b, "Amend need"));
  const instructions = "Meet inside the east entrance after ringing twice";
  const reason = "Four additional families asked for assistance";
  const i = b.getByLabel("Instructions"),
    r = b.getByLabel("Reason");
  await b.getByLabel("Target quantity").fill("20");
  await i.fill(instructions);
  await r.fill(reason);
  const patches: number[] = [];
  b.on("request", (req) => {
    if (req.method() === "PATCH") patches.push(req.postDataJSON().version);
  });
  await revise(c, "B", { targetQty: 24 });
  const competing = (await getBoard(c)).needs.find((n) => n.id === "B")!;
  const latest = button(b, "Review latest version");
  // Observe a real background read while focus stays inside the amendment.
  await b.waitForResponse(
    (res) => res.url().endsWith("/board") && res.status() === 200,
  );
  await expect(latest).toBeEnabled();
  await expect(i).toHaveValue(instructions);
  await expect(r).toHaveValue(reason);
  await expect(r).toBeFocused();
  expect(patches).toEqual([]);
  await enter(latest);
  await expect(i).toHaveValue(instructions);
  await expect(r).toHaveValue(reason);
  await enter(button(b, "Review changes"));
  await expect(panel(b)).toContainText(/24\s*(?:to|→)\s*20/i);
  await expect(panel(b)).toContainText(instructions);
  expect(patches).toEqual([]);
  await enter(button(b, "Confirm changes"));
  await expect(panel(b)).toHaveCount(0);
  expect(patches).toEqual([competing.version]);
  const after = await getBoard(c);
  const need = (id: string) => after.needs.find((n) => n.id === id)!;
  expect(need("B")).toMatchObject({ instructions, targetQty: 20 });
  const reserve = (needId: string) => ({
    lotId: "L2",
    needId,
    quantity: 2,
    requirementsRevision: need(needId).requirementsRevision,
  });
  const first = await submit(x, "missions", reserve("B"));
  const second = await submit(y, "missions", reserve("C"));
  const mission = "missions/" + first.id;
  await submit(x, mission + "/pickup", {
    version: 1,
    requirementsRevision: need("B").requirementsRevision,
  });
  await revise(c, "B", { targetQty: 10 });
  await refresh(c);
  const row = (id: string) =>
    c.locator(".coverage-row").filter({ hasText: "Site " + id });
  await expect(row("A")).toContainText("0 requested");
  await expect(row("B")).toContainText("12 received");
  await expect(row("B")).toContainText("2 committed");
  await expect(row("B")).toContainText("0 unassigned");
  await expect(row("B")).toContainText(
    "Above target by 4 · 2 active · 2 already received",
  );
  await expect(row("C")).toContainText("2 committed");
  await expect(row("C")).toContainText("6 unassigned");
  const shared = await getBoard(c);
  expect(shared.lots.find((l) => l.id === "L2")).toMatchObject({
    reservedQty: 2,
    inTransitQty: 2,
  });
  const scoped = await getBoard(b);
  expect(scoped.needs.map((n) => n.id)).toEqual(["B"]);
  expect(scoped.missions.every((m) => m.currentNeedId === "B")).toBe(true);
  expect(scoped.missions.find((m) => m.id === first.id)).toMatchObject({
    state: "IN_TRANSIT",
  });
  expect((await b.request.get("/api/v1/missions/" + second.id)).status()).toBe(
    404,
  );
  const preview = await page.request.get("/api/v1/public/demo");
  expect(preview.status()).toBe(200);
  const sanitized = await preview.json();
  expect(sanitized.incidents).toEqual([]);
  expect(
    sanitized.missions.every(
      (m: { volunteerName: string }) => m.volunteerName === "Volunteer",
    ),
  ).toBe(true);
  // This drive now contains real (fictional) private names, incident text,
  // revised instructions and a long location name. Inspect the actual public
  // mission entry, including hidden DOM nodes and scene data attributes.
  await page.goto(base + "/#/mission/" + first.id);
  await expect(panel(page)).toContainText("Volunteer");
  await expect(page.locator(".atlas-stage")).toHaveAttribute(
    "data-graphics",
    /^(flat|ready)$/,
    { timeout: 20000 },
  );
  const markup = await page.content();
  for (const sensitive of [
    instructions,
    reason,
    "Bundle count disagrees",
    "very long fictional name",
    scoped.missions[0].volunteerName,
  ]) {
    expect(JSON.stringify(sanitized)).not.toContain(sensitive);
    expect(markup).not.toContain(sensitive);
  }
  const cached = await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    const paths = [];
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const request of await cache.keys()) {
        const url = new URL(request.url);
        paths.push(
          url.origin === location.origin
            ? url.pathname + url.search
            : "cross-origin",
        );
      }
    }
    return paths;
  });
  expect(cached).toContain("/");
  expect(
    cached.filter((path) => !/^\/(?:assets\/[^?]+|mark\.svg)?$/.test(path)),
  ).toEqual([]);
  await c.goto(base + "/#/mission/" + first.id);
  await enter(button(c, "Propose destination"));
  await panel(c)
    .getByRole("radio", { name: /Site C/ })
    .press("Space");
  const note =
    "Site B revised its request. Site C can take this smaller bundle.";
  const proposalReason = c.getByLabel("Reason");
  await proposalReason.fill(note);
  const routes: number[] = [];
  c.on("request", (req) => {
    if (req.url().endsWith("/reroute-proposals"))
      routes.push(req.postDataJSON().version);
  });
  const current = shared.missions.find((m) => m.id === first.id)!;
  await submit(x, mission + "/incidents", {
    version: current.version,
    reason: "Site B asked me to wait for instructions",
  });
  await c.waitForResponse(
    (res) => res.url().endsWith("/board") && res.status() === 200,
  );
  await expect(button(c, "Review latest version")).toBeEnabled();
  await expect(proposalReason).toHaveValue(note);
  expect(routes).toEqual([]);
  await enter(button(c, "Review latest version"));
  await expect(proposalReason).toHaveValue(note);
  await panel(c)
    .getByRole("radio", { name: /Site C/ })
    .press("Space");
  await enter(button(c, "Review proposal"));
  expect(routes).toEqual([]);
  await enter(button(c, "Send proposal"));
  await expect(panel(c)).toHaveCount(0);
  expect(routes).toEqual([current.version + 1]);
  await refresh(x);
  const proposed = await getBoard(c);
  expect(proposed.missions.find((m) => m.id === first.id)).toMatchObject({
    currentNeedId: "B",
    proposal: { needId: "C" },
  });
  expect(proposed.lots).toEqual(shared.lots);
  expect(proposed.needs).toEqual(shared.needs);
  // Hold the browser request while another actor commits a real demand change.
  await x.route(
    "**/reroute-acceptances",
    async (route) => {
      await revise(c, "C", {
        targetQty: 0,
        instructions: "Revised after the proposal",
      });
      await route.continue();
    },
    { times: 1 },
  );
  const acceptance = x.waitForResponse((res) =>
    res.url().endsWith("/reroute-acceptances"),
  );
  await enter(button(x, "Accept destination"));
  const rejected = await acceptance;
  expect(rejected.status()).toBe(409);
  const problem = await rejected.json();
  await expect(x.locator("body")).toContainText(problem.detail);
  await expect(x.locator(".thread .proposed")).toContainText(
    "The request changed after this proposal",
  );
  await expect(x.locator(".thread .proposed")).not.toContainText(
    /accept by|Revised after the proposal/i,
  );
  await expect(button(x, "Accept destination")).toHaveCount(0);
  await x.evaluate(() => window.scrollTo(0, 0));
  await snap(x, "rejected-1440");
  await expect(x.locator("main")).toContainText(
    /Accepted destination\s*Site B/i,
  );
  const final = await getBoard(c);
  expect(final.lots).toEqual(proposed.lots);
  expect(final.needs.find((n) => n.id === "B")).toEqual(
    proposed.needs.find((n) => n.id === "B"),
  );
  expect(final.needs.find((n) => n.id === "C")).toMatchObject({
    targetQty: 0,
    reservedQty: 2,
    inTransitQty: 0,
    openBalance: -2,
  });
  expect(final.missions.find((m) => m.id === first.id)).toEqual(
    proposed.missions.find((m) => m.id === first.id),
  );
  await submit(c, mission + "/returns", {
    version: final.missions.find((m) => m.id === first.id)!.version,
    confirmed: true,
    reason: "Full return at West after failed acceptance",
  });
  await submit(y, "missions/" + second.id + "/cancel", { version: 1 });
  console.log(
    "Changed version review preserved both drafts, shared L2 verified across B and C. Real acceptance 409",
    problem.code,
  );
  await Promise.all([x, y, b, c].map((p) => p.close()));
});

test("Legacy report preserved through transient failure, rejection, reload and deliberate same-key recovery", async ({
  browser,
}) => {
  const p = await account(browser, "volA", 390, 844);
  const original = await getBoard(p);
  const m = original.missions.find(
    (m) => m.state === "RETURNED" && m.currentNeedId === "C",
  )!;
  expect(m.quantity).toBe(8);
  const legacy = {
    actor: "demo/volA",
    key: crypto.randomUUID(),
    created: Date.now(),
    path: "missions/" + m.id + "/delivery-reports",
    command: "delivery-reports",
    body: {
      version: m.version,
      needId: "C",
      reportedAt: new Date().toISOString(),
    },
  };
  const attempts: { key: string; body: unknown }[] = [];
  await p.route("**/delivery-reports", async (route) => {
    const request = route.request();
    attempts.push({
      key: request.headers()["idempotency-key"],
      body: request.postDataJSON(),
    });
    if (attempts.length === 1)
      return route.fulfill({
        status: 503,
        json: { code: "SERVICE_TEMPORARILY_UNAVAILABLE" },
      });
    if (attempts.length === 2)
      return route.fulfill({
        status: 409,
        json: { code: "DESTINATION_CHANGED" },
      });
    return route.continue();
  });
  await storedReports(p, legacy);
  await p.reload();
  await expect
    .poll(async () => (await storedReports(p))[0]?.sync?.state)
    .toBe("retry");
  const { sync } = (await storedReports(p))[0];
  expect(sync.nextAttempt).toBeGreaterThan(sync.lastAttempt);
  await expect(p.getByText(/Destination disputed/)).toBeVisible();
  expect((await storedReports(p))[0]).toMatchObject({
    ...legacy,
    sync: { state: "rejected", attempts: 2 },
  });
  await p.reload();
  await expect(p.getByText(/Destination disputed/)).toBeVisible();
  await refresh(p);
  expect(attempts).toHaveLength(2);
  await enter(button(p, "Try now"));
  await expect(p.getByText(/Incident recorded for review/)).toBeVisible();
  expect(attempts).toEqual(
    Array(3).fill({ key: legacy.key, body: legacy.body }),
  );
  expect(await storedReports(p)).toEqual([]);
  const after = await getBoard(p);
  expect(after.missions.find((i) => i.id === m.id)?.state).toBe("RETURNED");
  expect(after.lots).toEqual(original.lots);
  expect(after.needs).toEqual(original.needs);
  // Restore an old device copy of the committed report. Prove that an
  // interrupted 401 can be recovered manually after the replay age cutoff.
  const old = Date.now() - 25 * 3600000;
  await storedReports(p, {
    ...legacy,
    format: 1,
    created: old,
    sync: {
      state: "auth",
      attempts: 1,
      lastAttempt: old + 1000,
      nextAttempt: old + 1000,
      code: "LOGIN",
    },
  });
  await sign(p, "volA");
  await expect(
    p.getByText(/Automatic sending paused after 24 hours/),
  ).toBeVisible();
  await refresh(p);
  expect(attempts).toHaveLength(3);
  await enter(button(p, "Try now"));
  await expect.poll(() => storedReports(p)).toEqual([]);
  expect(attempts).toEqual(
    Array(4).fill({ key: legacy.key, body: legacy.body }),
  );
  expect((await getBoard(p)).missions).toEqual(after.missions);
  console.log(
    "After 25 hours and an auth failure only explicit same-actor retry replayed the already committed key.",
  );
  console.log(
    "Legacy intent preserved for three attempts. Injected 503 and 409. Real late report recorded as an incident with no custody reversal.",
  );
  await p.close();
});
test("A real cross-tab logout hides coordinator activity and prevents offline fallback after denial", async ({
  browser,
}) => {
  const p = await account(browser, "coord");
  await launch(p, "Activity");
  await expect(panel(p).locator(".activity li").first()).toBeVisible();
  const other = await p.context().newPage();
  await sign(other, "");
  expect((await p.request.get(base + "/api/v1/board")).status()).toBe(401);
  await p.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(
    p.getByRole("heading", { name: "Sign in to continue" }),
  ).toBeVisible();
  await expect(panel(p)).toHaveCount(0);
  await expect(p.locator(".activity,.coverage-row,.atlas-stage")).toHaveCount(
    0,
  );
  expect(
    await p.evaluate(() => [
      sessionStorage.getItem("active"),
      sessionStorage.getItem("wr-instructions"),
    ]),
  ).toEqual([null, null]);
  await snap(p, "session-expired-1440");
  await p.context().setOffline(true);
  await p.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(
    p.getByRole("heading", { name: "Sign in to continue" }),
  ).toBeVisible();
  await p.context().close();
});

test("Incomplete mission links cannot select a stock suggestion and narrow receiving headers stay intact", async ({
  browser,
}) => {
  const p = await account(browser, "volA", 390, 844);
  await expect(p.locator(".match").first()).toBeVisible();
  await p.goto(base + "/#/mission");
  await expect(panel(p)).toContainText("no longer available");
  await expect(button(p, "Claim pickup")).toHaveCount(0);
  await sign(p, "siteA");
  for (const width of [360, 381, 390, 399, 400, 412]) {
    await p.setViewportSize({ width, height: 844 });
    await p.evaluate(() => document.fonts.ready);
    await checkReflow(p, "receiving " + width);
    const home = p.getByRole("button", { name: /drive overview/i });
    for (const control of [home, find(p)]) {
      await expect(control).toBeInViewport({ ratio: 1 });
      await control.click({ trial: true });
    }
    const logo = home
      .getByText("WarmRelay", { exact: true })
      .or(home.filter({ hasText: "WarmRelay" }))
      .last();
    await expect(logo).toBeVisible();
    expect(
      await logo.evaluate((el) => {
        const nodes = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let n = nodes.nextNode(); n; n = nodes.nextNode()) {
          const idx = n.textContent?.indexOf("WarmRelay") ?? -1;
          if (idx === -1) continue;
          const range = document.createRange();
          range.setStart(n, idx);
          range.setEnd(n, idx + 9);
          return range.getClientRects().length;
        }
        return 0;
      }),
    ).toBe(1);
    if (width === 390) await snap(p, "receiving-390");
  }
  await p.context().close();
});
test("Slow live fetch, recoverable outage and workspace-limit screen with no partial totals", async ({
  browser,
}) => {
  const p = await account(browser, "coord");
  let release!: () => void;
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  await p.route(
    "**/board",
    async (route) => {
      await wait;
      return route.fulfill({
        status: 503,
        json: { code: "SERVICE_TEMPORARILY_UNAVAILABLE" },
      });
    },
    { times: 1 },
  );
  await p.reload();
  try {
    await expect(p.getByRole("status")).toContainText("Loading drive");
    expect(
      await p.evaluate(() => document.body.getBoundingClientRect().top),
    ).toBe(0);
    await snap(p, "loading-1440");
  } finally {
    release();
  }
  await expect(
    p.getByRole("heading", { name: "The drive is unavailable" }),
  ).toBeVisible();
  await enter(button(p, "Try again"));
  await expect(p.locator(".coverage-row")).toHaveCount(4);
  expect(
    await p.evaluate(() => document.body.getBoundingClientRect().top),
  ).toBe(0);
  await p.route("**/board", (route) =>
    route.fulfill({ status: 503, json: { code: "WORKSPACE_LIMIT" } }),
  );
  await enter(button(p, "Refresh drive"));
  // Wait for all prior headings to be replaced before matching the sole
  // failure heading. A scalar assertion throws while the board is still live.
  await expect(p.getByRole("heading")).toHaveText([
    "Drive exceeds workspace capacity",
  ]);
  await expect(p.locator("main")).toContainText("Totals are unavailable");
  await expect(
    p.locator(".coverage-row,.atlas-anchor,.atlas-stage"),
  ).toHaveCount(0);
  await snap(p, "workspace-limit-1440");
  await scan(p, "workspace limit (injected 503)");
  expect(issues).toEqual([]);
  await p.close();
});
