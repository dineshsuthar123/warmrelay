import { test, expect } from "@playwright/test";
import { base, button, enter, panel, scan, checkReflow } from "./support";
import type { Board, Mission } from "../../packages/contracts";

const path = "/api/v1/public/demo";

test("Public origins, illustrative custody and closing request use the read-only drive", async ({
  browser,
}) => {
  const context = await browser.newContext({
    baseURL: base,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
  });
  const p = await context.newPage();
  const requests: string[] = [];
  p.on("request", (r) => {
    const url = new URL(r.url());
    if (url.pathname.startsWith("/api/"))
      requests.push(r.method() + " " + url.pathname);
  });
  await p.goto("/");
  const origins = p.locator(".origins");
  const north = origins.locator("summary").filter({ hasText: "North" });
  await expect(origins.locator("summary")).toHaveCount(2);
  await expect(north).toContainText("12 available · 12 ready");
  await north.tap();
  const lot = origins.getByRole("button", { name: /Lot #L1/ });
  await enter(lot);
  await expect(panel(p)).toContainText("Written off");
  await expect(button(p, "Correct available stock")).toHaveCount(0);
  await p.keyboard.press("Escape");
  await expect(lot).toBeFocused();
  await p.keyboard.press("Escape");
  await expect(north).toBeFocused();
  const story = p.locator(".handoff-story");
  const note = story.locator("p:visible");
  const totals = p.locator(".custody-edge");
  const before = await totals.innerText();
  await enter(button(story, "Pickup"));
  await expect(note).toContainText("responsibility");
  await button(story, "Report").tap();
  await expect(note).toContainText("stays open");
  await button(story, "Receipt").tap();
  await expect(note).toContainText("independently confirm");
  await expect(p.locator(".atlas-stage")).toHaveAttribute(
    "data-final-stitch",
    "0",
  );
  await expect(p.locator(".record-excerpt")).toContainText("No recent events");
  expect(await totals.innerText()).toBe(before);
  await scan(p, "public illustration and origins");
  const next = p.locator(".cloth-end button");
  await enter(next);
  await expect(panel(p)).toContainText("Site A");
  await p.keyboard.press("Escape");
  await expect(next).toBeFocused();
  expect([...new Set(requests)]).toEqual(["GET " + path]);
  await context.close();
});

// Vary only the redacted GET. No commands or simulated successful writes.
test("Mixed readiness, overnight hours, empty locations and stale data remain explicit", async ({
  page: p,
}) => {
  await p.emulateMedia({ reducedMotion: "reduce" });
  await p.setViewportSize({ width: 360, height: 800 });
  let stale = false;
  await p.route("**" + path, async (r) => {
    if (stale) return r.fulfill({ status: 503, json: { code: "UNAVAILABLE" } });
    const response = await r.fetch(),
      b: Board = await response.json();
    const north = b.locations.find((l) => l.id === "north")!;
    north.name =
      "Collection desk beside the municipal community hall near the old railway station";
    const tomorrow = Date.parse(b.now) + 86400000;
    north.end = new Date(tomorrow).toISOString();
    const west = b.lots.find((l) => l.collectionPointId === "west")!;
    west.collectionPointId = "north";
    west.end = b.now;
    b.suggestions = b.suggestions.filter((s) => s.lotId !== west.id);
    b.locations.push(
      ...Array.from({ length: 30 }, (_, i) => ({
        ...north,
        name: "Warehouse " + i,
        id: "extra" + i,
      })),
    );
    await r.fulfill({ response, json: b });
  });
  await p.goto("/");
  const origins = p.locator(".origins");
  const points = origins.locator("summary");
  await expect(points).toHaveCount(4);
  await expect(origins).toContainText("4 of 32");
  await expect(points.first()).toContainText("20 available · 12 ready");
  await expect(points.first().locator(".depot-hours")).toHaveText(
    /\d+ \w+ · \d\d:\d\d – \d+ \w+ · \d\d:\d\d IST/,
  );
  await expect(points.nth(1)).toContainText("0 available · 0 ready");
  await enter(points.first());
  await expect(origins).toContainText("Collection window closed");
  await expect(origins).toContainText("Ready for collection");
  await checkReflow(p, "open long collection origin");
  await enter(button(origins, "All locations"));
  await expect(p.locator(".location-list")).toContainText("Warehouse 29");
  await p.goBack();
  stale = true;
  await button(p, "Refresh drive").click();
  await expect(origins).toContainText(
    "Stock and collection windows may have changed",
  );
  await expect(points.first()).toContainText("20 available · 12 ready");
});

test("Active custody leads through filtering. A poll cannot displace a focused event", async ({
  page: p,
}) => {
  await p.emulateMedia({ reducedMotion: "reduce" });
  let newer = false;
  await p.route("**" + path, async (r) => {
    const response = await r.fetch(),
      b: Board = await response.json();
    const l = b.lots[0],
      n = b.needs[0];
    const time = (offset: number) =>
      new Date(Date.parse(b.now) - offset * 60000).toISOString();
    const picked: Mission = {
      id: "picked",
      state: "IN_TRANSIT",
      quantity: 1,
      skuId: l.skuId,
      lotId: l.id,
      currentNeedId: n.id,
      version: 2,
      volunteerName: "Volunteer",
      acknowledgedRequirementsRevision: n.requirementsRevision,
      reservationExpiresAt: time(-10),
      createdAt: time(5),
      updatedAt: time(4),
      pickupConfirmedAt: time(4),
    };
    b.missions = [
      picked,
      {
        ...picked,
        id: "received",
        state: "DELIVERED",
        confirmedBy: "Authorized staff",
        receiptConfirmedAt: time(1),
      },
      {
        ...picked,
        id: "returned",
        state: "RETURNED",
        confirmedBy: "Authorized staff",
        returnConfirmedAt: time(2),
      },
    ];
    l.availableQty -= 2;
    l.inTransitQty++;
    l.deliveredQty++;
    n.openBalance -= 2;
    n.inTransitQty++;
    n.fulfilledQty++;
    b.suggestions = [];
    b.activity = [
      ["receipts", "confirmed receipt", "received"],
      ["returns", "confirmed a full return", "returned"],
      ["expire", "released an expired reservation", "unavailable"],
      ["pickup", "confirmed collection", "picked"],
      ["reserve", "reserved blankets", "picked"],
    ].map(([command, message, missionId], i) => ({
      command,
      message,
      missionId,
      id: command,
      actor: "Sample drive",
      at: time(i + 1),
    }));
    if (newer) {
      b.activity.unshift({
        id: "correction",
        actor: "Sample drive",
        command: "adjustments",
        message: "corrected available stock",
        at: b.now,
      });
      b.locations[0].name = "Revised location";
    }
    await r.fulfill({ response, json: b });
  });
  await p.goto("/");
  const area = p.locator(".strand-book"),
    handoff = area.locator(".custody-strand");
  await expect(handoff).toContainText("With volunteer");
  await area.getByRole("searchbox").fill("no matching destination");
  await expect(area).toContainText("No handoffs match");
  await expect(p.locator(".handoff-story")).toBeHidden();
  await enter(button(area, "Clear filters"));
  await enter(handoff);
  await expect(panel(p)).toContainText("Accepted destination");
  await expect(button(p, "Report delivery")).toHaveCount(0);
  await p.keyboard.press("Escape");
  const rows = p.locator(".record-excerpt .activity li");
  await expect(rows).toHaveCount(5);
  await expect(rows.nth(2)).toContainText("released an expired reservation");
  await expect(rows.nth(2).getByRole("button")).toHaveCount(0);
  const prior = rows.last().getByRole("button");
  await prior.focus();
  newer = true;
  await expect(p.locator(".register")).toContainText("Revised location", {
    timeout: 14000,
  });
  await expect(prior).toBeFocused();
  await expect(rows.last()).toContainText("reserved blankets");
  await p.mouse.move(0, 0);
  await p.keyboard.press("Tab");
  await expect(rows.first()).toContainText("corrected available stock");
  await expect(rows).toHaveCount(5);
  await enter(rows.nth(2).getByRole("button"));
  await expect(panel(p)).toContainText("Return confirmed by Authorized staff");
  await p.keyboard.press("Escape");
  await enter(rows.nth(1).getByRole("button"));
  await expect(panel(p)).toContainText("Receipt confirmed by Authorized staff");
  await p.keyboard.press("Escape");
  await enter(button(p, "View recent activity"));
  await expect(panel(p).locator(".activity li")).toHaveCount(6);
});
