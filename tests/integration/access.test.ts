import { randomUUID } from "node:crypto";
import { test, expect } from "vitest";
import {
  isolatedDrive,
  rows,
  row,
  byPrefix,
  put,
  snapshot,
  request,
  ok,
  denied,
  claim,
  reserve,
  path,
  pickupBody,
  mission,
  collect,
  receipt,
  back,
  report,
  propose,
  acceptance,
  amendment,
  board,
  iso,
  handle,
} from "./fixture";
import type { Need } from "../../packages/contracts";
isolatedDrive();
function fields() {
  const start = iso(Date.now() - 30000),
    end = iso(Date.now() + 3600000);
  return {
    location: {
      start,
      end,
      name: "Synthetic point",
      kind: "COLLECTION",
      instructions: "Meet at gate",
    },
    lot: {
      start,
      end,
      collectionPointId: "north",
      receivedQty: 3,
      accepted: true,
      notes: "PRIVATE NOTE",
    },
    need: {
      start,
      end,
      receivingSiteId: "A",
      targetQty: 4,
      validUntil: end,
      status: "OPEN",
      urgency: "NORMAL",
      instructions: "Use gate two",
    },
  };
}

test("reject absent key, non-integral, nonpositive or oversized counts and client authority fields", async () => {
  const before = await rows();
  const r = await handle({
    method: "POST",
    path: "/api/v1/missions",
    subject: "volA",
    body: claim(),
  });
  expect([400, 422]).toContain(r.status);
  for (const invalid of [0, -1, 1.1, 10001, Number.MAX_SAFE_INTEGER])
    await denied("volA", "/missions", claim(invalid));
  for (const override of [
    { volunteerSubject: "volB" },
    { role: "coordinator" },
    { demo: true },
    { organizationId: "other" },
    { subject: "volB" },
  ]) {
    await denied("volA", "/missions", { ...claim(1), ...override });
  }
  const { location, lot, need } = fields();
  await denied("coord", "/locations", { ...location, end: location.start });
  await denied("coord", "/lots", { ...lot, accepted: false });
  await denied("siteA", "/needs", { ...need, targetQty: -1 });
  await denied("siteA", "/needs", { ...need, validUntil: iso(0) });
  expect(await rows()).toEqual(before);
});

test("administer a new location, inspected lot and scoped request. Public projection must be sanitized", async () => {
  const { location, lot, need } = fields();
  const hub = ok(await request("coord", "/locations", location));
  const inventory = ok(
    await request("coord", "/lots", { ...lot, collectionPointId: hub.id }),
  );
  const site = ok(
    await request("coord", "/locations", {
      ...location,
      kind: "RECEIVING",
      name: "New site",
    }),
  );
  const demand = ok(
    await request("coord", "/needs", { ...need, receivingSiteId: site.id }),
  );
  ok(await request("siteA", "/needs", need));
  const m = await collect();
  ok(
    await request("coord", path(m, "receipts"), {
      ...receipt(m),
      reason: "PRIVATE REASON",
    }),
  );
  const privateView = await board();
  expect(privateView.suggestions).toContainEqual({
    lotId: inventory.id,
    needId: demand.id,
    quantity: 3,
  });
  expect(privateView.lots.find((l) => l.id === inventory.id)?.notes).toBe(
    "PRIVATE NOTE",
  );
  const r = await request(undefined, "/public/demo");
  expect(r.status).toBe(200);
  const publicData = JSON.stringify(r.body);
  expect(publicData).not.toMatch(
    /PRIVATE NOTE|PRIVATE REASON|volA|volB|volunteerSubject|MEMBER#|IDEMPOTENCY#|ORG#|password|token/,
  );
  expect(JSON.stringify(await board("volA"))).not.toContain("PRIVATE NOTE");
  await denied(undefined, "/public/demo", claim());
  await denied(undefined, "/missions", claim());
  await denied(undefined, "/board");
  await denied("outsider", "/board");
});

test("a receiving panel only exposes assignments and requests at its own site", async () => {
  const m = await collect();
  const b = await board("siteB");
  expect(b.needs.length).toBeGreaterThan(0);
  expect(b.needs.every((n) => n.receivingSiteId === "B")).toBe(true);
  expect(b.missions).toHaveLength(0);
  expect(JSON.stringify(b)).not.toContain(m.id);
  for (const actor of ["volB", "siteB"]) {
    await denied(actor, "/missions/" + m.id);
    await denied(actor, path(m, "incidents"), {
      version: m.version,
      actualQty: 3,
      reason: "No authority",
    });
  }
  const n = row(await rows(), "NEED#A") as Need;
  await denied("siteB", "/needs/A", amendment(n, 3));
  await denied("siteB", "/needs", fields().need);
  await denied("siteB", path(m, "receipts"), receipt(m));
  await denied("siteA", path(m, "returns"), back(m));
  await denied("siteA", path(m, "delivery-reports"), report(m));
  await denied("coord", path(m, "receipts"), receipt(m));
  ok(
    await request("coord", path(m, "receipts"), {
      ...receipt(m),
      reason: "Count verified with receiving desk",
    }),
  );
  expect(byPrefix(await rows(), "EVENT").map((e) => e.reason)).toContain(
    "Count verified with receiving desk",
  );
});

test("volunteer cannot write coordinator or receiving commands, take another assignment or redirect others", async () => {
  const { location, lot, need } = fields();
  const m = await reserve(),
    b = await rows();
  await denied("volB", path(m, "cancel"), { version: m.version });
  await denied("volB", path(m, "pickup"), pickupBody(m));
  await denied("volB", path(m, "review-need"), pickupBody(m));
  await denied("volA", "/locations", location);
  await denied("volA", "/lots", lot);
  await denied("volA", "/needs", need);
  await denied("volA", "/needs/A", amendment(row(b, "NEED#A") as Need, 1));
  await denied("volA", "/lots/L2/adjustments", {
    version: 1,
    writeOffQty: 1,
    reason: "Unauthorized",
  });
  await denied(
    "volA",
    "/missions",
    claim(1, "L2", "C"),
    "ACTIVE_MISSION_EXISTS",
  );
  ok(await request("volA", path(m, "pickup"), pickupBody(m)));
  const collected = await mission(m.id);
  await denied("volA", path(m, "reroute-proposals"), {
    version: collected.version,
    needId: "B",
    requirementsRevision: 1,
    reason: "Unauthorized",
  });
  await denied("volA", path(m, "receipts"), receipt(collected));
  await denied("volA", path(m, "returns"), back(collected));
  const p = await propose(collected);
  await denied("volB", path(p, "reroute-acceptances"), acceptance(p));
  await denied("volB", path(p, "delivery-reports"), report(p));
});

test("same subject acquiring receiving or coordinator authority cannot self-confirm", async () => {
  const m = await collect(),
    base = await rows();
  const user = row(base, "MEMBER#volA");
  await put({
    ...user,
    role: "receiving",
    siteIds: ["A"],
    version: user.version + 1,
  });
  await denied("volA", path(m, "receipts"), receipt(m));
  await put({
    ...user,
    role: "coordinator",
    siteIds: ["A", "north"],
    version: user.version + 2,
  });
  await denied("volA", path(m, "receipts"), {
    ...receipt(m),
    reason: "Conflicted identity",
  });
  await denied("volA", path(m, "returns"), back(m));
  await snapshot(0, base);
});

test("replay authorization and lookup are scoped by actor, active membership, role, site and organization", async () => {
  const key = randomUUID(),
    body = claim();
  const m = await reserve("volA", body, key);
  const lookup = "/operations/reserve/" + key;
  const status = await request("volA", lookup);
  expect(status.status).toBe(200);
  expect(JSON.stringify(status.body)).toContain(m.id);
  for (const actor of [undefined, "volB", "outsider", "coord"])
    await denied(actor, lookup);
  // Same key belongs to another principal. Its intent must not replay volA.
  const b = await reserve("volB", claim(8, "L2", "C"), key);
  expect(b.id).not.toBe(m.id);
  const user = row(await rows(), "MEMBER#volA");
  for (const override of [
    { active: false },
    { role: "receiving", siteIds: ["A"] },
    { organizationId: "other" },
  ]) {
    await put({ ...user, ...override, version: user.version + 1 });
    await denied("volA", lookup);
    await denied("volA", "/missions", body, undefined, key);
  }
  await put(user);
  ok(await request("volA", path(m, "pickup"), pickupBody(m)));
  const picked = await mission(m.id);
  ok(await request("siteA", path(m, "receipts"), receipt(picked), key));
  const receiver = row(await rows(), "MEMBER#siteA");
  await put({ ...receiver, siteIds: ["B"], version: receiver.version + 1 });
  await denied("siteA", path(m, "receipts"), receipt(picked), undefined, key);
  await denied("siteA", "/operations/receipts/" + key);
});

test("a mission command key cannot be reused for another resource with the same body", async () => {
  const one = await reserve();
  const key = randomUUID();
  ok(await request("volA", path(one, "cancel"), { version: one.version }, key));
  const two = await reserve();
  await denied(
    "volA",
    path(two, "cancel"),
    { version: two.version },
    "IDEMPOTENCY_KEY_REUSED",
    key,
  );
  expect((await mission(two.id)).state).toBe("RESERVED");
});

test("real records under another partition cannot be fetched or used in mutation paths", async () => {
  const { location, lot, need } = fields();
  const m = await collect("volA", claim(1));
  const all = await rows();
  for (const original of [
    "LOCATION#north",
    "LOCATION#A",
    "LOT#L2",
    "NEED#A",
    "MISSION#" + m.id,
    "MEMBER#volA",
  ]) {
    const source = row(all, original);
    const kind = original.split("#")[0];
    const id =
      kind === "LOCATION" && original.endsWith("north")
        ? "foreignHub"
        : "foreign";
    await put({
      ...source,
      PK: "ORG#other",
      organizationId: "other",
      SK: kind + "#" + id,
      id,
    });
  }
  const foreign = await rows("ORG#other");
  expect(foreign).toHaveLength(6);
  await denied("coord", "/missions/foreign");
  await denied("coord", "/locations", { ...location, organizationId: "other" });
  await denied("coord", "/lots", { ...lot, collectionPointId: "foreignHub" });
  await denied("coord", "/needs", { ...need, receivingSiteId: "foreign" });
  await denied("coord", "/lots/foreign/adjustments", {
    version: 1,
    writeOffQty: 1,
    reason: "Denied",
  });
  await denied(
    "coord",
    "/needs/foreign",
    amendment(row(all, "NEED#A") as Need, 1),
  );
  await denied("volB", "/missions", claim(1, "foreign"));
  await denied("volB", "/missions", claim(1, "L2", "foreign"));
  await denied("volA", path(m, "delivery-reports"), {
    ...report(m),
    needId: "foreign",
  });
  const proposal = {
    version: m.version,
    needId: "B",
    requirementsRevision: 1,
    reason: "Denied",
  };
  await denied("coord", path(m, "reroute-proposals"), {
    ...proposal,
    needId: "foreign",
  });
  for (const [action, actor, body] of [
    ["cancel", "volA", { version: m.version }],
    ["review-need", "volA", pickupBody(m)],
    ["pickup", "volA", pickupBody(m)],
    ["delivery-reports", "volA", report(m)],
    ["receipts", "siteA", receipt(m)],
    ["returns", "coord", back(m)],
    ["reroute-proposals", "coord", proposal],
    [
      "reroute-acceptances",
      "volA",
      { version: m.version, proposalId: "anything" },
    ],
    ["incidents", "coord", { version: m.version, reason: "Denied" }],
  ] as const)
    await denied(actor, "/missions/foreign/" + action, body);
  expect(await rows("ORG#other")).toEqual(foreign);
}, 15000);

test("reconciliation flags drift without repairs and demo reset refuses active custody", async () => {
  const { reconcile, reset } = await import("../../scripts/data");
  await collect();
  await expect(reset()).rejects.toThrow(/active/);
  expect((await reconcile()).discrepancies).toEqual([]);
  const item = row(await rows(), "LOT#L1");
  await put({ ...item, availableQty: 1, inTransitQty: 11 });
  const corrupt = await rows();
  try {
    expect((await reconcile()).discrepancies.join()).toContain("L1");
    const read = await request("coord", "/board");
    expect(read.status).toBe(503);
    expect(read.body.retryable).toBe(true);
    expect(await rows()).toEqual(corrupt);
  } finally {
    await put(item);
  }
});

test("list pagination and filters cannot escape authorization or requested bounds", async () => {
  const read = (subject: string, query: Record<string, string>) =>
    handle({ method: "GET", path: "/api/v1/needs", subject, query });
  const page1 = await read("coord", { limit: "1" });
  expect(page1.body.items).toHaveLength(1);
  const page2 = await read("coord", {
    limit: "1",
    cursor: page1.body.nextCursor,
  });
  expect(page2.body.items).toHaveLength(1);
  expect(page1.body.items[0].id).not.toBe(page2.body.items[0].id);
  for (const query of [
    { limit: "500" },
    { cursor: "-1" },
    { site: "A" },
    { q: "x".repeat(65) },
  ] as Record<string, string>[]) {
    expect((await read("coord", query)).status).toBe(400);
  }
  const scoped = await read("siteB", { limit: "20" });
  expect(scoped.body.items).toMatchObject([{ receivingSiteId: "B" }]);
});
