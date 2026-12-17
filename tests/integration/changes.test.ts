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
  accept,
  acceptance,
  amend,
  amendment,
  board,
  iso,
  sweep,
} from "./fixture";
import type { Need } from "../../packages/contracts";
isolatedDrive();

test("a negative balance blocks review, collection and replacement even with current revision", async () => {
  const m = await reserve();
  const n = await amend(9);
  expect(n).toMatchObject({
    reservedQty: 12,
    openBalance: -3,
    requirementsRevision: 2,
  });
  await denied(
    "volA",
    path(m, "pickup"),
    pickupBody(m),
    "NEED_REQUIRES_REVIEW",
  );
  await denied(
    "volA",
    path(m, "review-need"),
    { version: m.version, requirementsRevision: 2 },
    "NEED_CAPACITY_CHANGED",
  );
  await denied("volA", path(m, "pickup"), {
    version: m.version,
    requirementsRevision: 2,
  });
  await denied(
    "volB",
    "/missions",
    claim(1, "L2", "A", 2),
    "NEED_CAPACITY_CHANGED",
  );
  ok(await request("volA", path(m, "cancel"), { version: m.version }));
  const after = await rows();
  expect(row(after, "LOT#L1").availableQty).toBe(12);
  expect(row(after, "NEED#A").openBalance).toBe(9);
  await denied("volB", "/missions", claim(1), "NEED_REQUIRES_REVIEW");
  await reserve("volB", claim(9, "L1", "A", 2));
});

test("material changes require explicit review. A consumed open balance of zero is enough at pickup", async () => {
  const m = await reserve("volA", claim(6));
  await amend(8);
  await reserve("volB", claim(2, "L2", "A", 2));
  await denied(
    "volA",
    path(m, "pickup"),
    { version: m.version, requirementsRevision: 2 },
    "NEED_REQUIRES_REVIEW",
  );
  ok(
    await request("volA", path(m, "review-need"), {
      version: m.version,
      requirementsRevision: 2,
    }),
  );
  const reviewed = await mission(m.id);
  expect(reviewed.acknowledgedRequirementsRevision).toBe(2);
  ok(await request("volA", path(m, "pickup"), pickupBody(reviewed)));
  expect(row(await rows(), "NEED#A")).toMatchObject({
    requirementsRevision: 2,
    inTransitQty: 6,
    reservedQty: 2,
    openBalance: 0,
  });
});

test("stale target edits fail. Closure preserves custody and factual receipt may exceed revised target", async () => {
  const m = await collect();
  const before = await rows();
  const n = await amend(0, "CLOSED");
  expect(n).toMatchObject({ targetQty: 0, openBalance: -12, inTransitQty: 12 });
  expect(row(await rows(), "LOT#L1")).toEqual(row(before, "LOT#L1"));
  expect(await mission(m.id)).toEqual(m);
  await denied(
    "siteA",
    "/needs/A",
    amendment(row(before, "NEED#A") as Need, 10),
  );
  ok(await request("siteA", path(m, "receipts"), receipt(m)));
  expect(row(await rows(), "NEED#A")).toMatchObject({
    targetQty: 0,
    fulfilledQty: 12,
    inTransitQty: 0,
    openBalance: -12,
  });
  const after = await amend(3);
  expect(after).toMatchObject({
    fulfilledQty: 12,
    reservedQty: 0,
    inTransitQty: 0,
    openBalance: -9,
  });
});

test("full story transfers precisely the demand side, then reports and confirms once", async () => {
  const initial = await board("volA");
  expect(initial.suggestions[0]).toMatchObject({
    quantity: 12,
    lotId: "L1",
    needId: "A",
  });
  const m = await collect();
  expect((await board("volB")).suggestions).toContainEqual({
    quantity: 8,
    lotId: "L2",
    needId: "C",
  });
  const baseline = await rows();
  await amend(0, "CLOSED");
  const proposed = await propose(m);
  expect(proposed.currentNeedId).toBe("A");
  expect(JSON.stringify(await board("siteA"))).not.toContain("Site B");
  expect(row(await rows(), "NEED#B").openBalance).toBe(12);
  const accepted = await accept(proposed);
  expect(accepted).toMatchObject({ currentNeedId: "B", state: "IN_TRANSIT" });
  const moved = await snapshot(3, baseline);
  expect(row(moved, "LOT#L1")).toEqual(row(baseline, "LOT#L1"));
  expect(row(moved, "NEED#A")).toMatchObject({
    inTransitQty: 0,
    openBalance: 0,
  });
  expect(row(moved, "NEED#B")).toMatchObject({
    inTransitQty: 12,
    openBalance: 0,
  });
  await denied("siteA", path(accepted, "receipts"), receipt(accepted));
  expect((await board("siteA")).missions).toHaveLength(0);
  expect(JSON.stringify(await board("siteA"))).not.toContain(m.id);
  expect(JSON.stringify(await board("siteB"))).not.toContain("Site A");
  const key = randomUUID(),
    payload = report(accepted);
  const send = () =>
    request("volA", path(accepted, "delivery-reports"), payload, key);
  expect(ok(await send())).toEqual(ok(await send()));
  const reported = await mission(m.id);
  expect(reported.state).toBe("DELIVERY_REPORTED");
  const pending = await snapshot(1, moved);
  expect(row(pending, "LOT#L1").inTransitQty).toBe(12);
  expect(row(pending, "MEMBER#volA").activeMissionId).toBe(m.id);
  const receiptKey = randomUUID();
  const confirm = () =>
    request("siteB", path(reported, "receipts"), receipt(reported), receiptKey);
  expect(ok(await confirm())).toEqual(ok(await confirm()));
  const done = await snapshot(1, pending);
  expect(row(done, "LOT#L1")).toMatchObject({
    inTransitQty: 0,
    deliveredQty: 12,
    availableQty: 0,
  });
  expect(row(done, "NEED#B")).toMatchObject({
    inTransitQty: 0,
    fulfilledQty: 12,
    openBalance: 0,
  });
  expect(row(done, "MEMBER#volA").activeMissionId).toBeUndefined();
  expect(row(done, "MISSION#" + m.id)).toMatchObject({
    state: "DELIVERED",
    confirmedBy: expect.any(String),
  });
});

test("unheld proposal cannot overwrite a newly full site, or an amended destination", async () => {
  const m = await collect("volA", claim(8));
  const proposed = await propose(m);
  const before = await rows();
  // Fill B after acceptance has read the capacity but before it may commit.
  let crossed = false;
  const r = await request(
    "volA",
    path(proposed, "reroute-acceptances"),
    acceptance(proposed),
    undefined,
    {
      beforeCommit: async () => {
        if (!crossed) {
          crossed = true;
          await reserve("volB", claim(8, "L2", "B"));
        }
      },
    },
  );
  expect(crossed).toBe(true);
  expect(r.status).toBe(409);
  const after = await snapshot(1, before);
  expect(row(after, "NEED#A")).toEqual(row(before, "NEED#A"));
  expect(row(after, "NEED#B")).toMatchObject({
    reservedQty: 8,
    openBalance: 4,
  });
  expect(await mission(m.id)).toEqual(proposed);
  await amend(16, "OPEN", "B");
  await denied(
    "volA",
    path(proposed, "reroute-acceptances"),
    acceptance(proposed),
  );
  expect((await mission(m.id)).currentNeedId).toBe("A");
});

test("replaced, guessed and expired proposals cannot redirect a mission", async () => {
  const m = await collect("volA", claim(8));
  const first = await propose(m);
  const second = await propose(first, "C");
  expect(first.proposal!.id).not.toBe(second.proposal!.id);
  await denied("volA", path(m, "reroute-acceptances"), acceptance(first));
  await denied("volA", path(m, "reroute-acceptances"), {
    ...acceptance(first),
    version: second.version,
  });
  await denied("volA", path(m, "reroute-acceptances"), {
    ...acceptance(second),
    proposalId: "foreign",
  });
  await denied(
    "volA",
    path(m, "reroute-acceptances"),
    acceptance(second),
    undefined,
    undefined,
    { clock: () => Date.parse(second.proposal!.expiresAt) },
  );
  expect((await mission(m.id)).currentNeedId).toBe("A");
});

test("report wins against unaccepted reroute, including harmless proposal version drift", async () => {
  const m = await collect();
  const proposed = await propose(m);
  const before = await rows();
  let crossed = false;
  const r = await request(
    "volA",
    path(m, "reroute-acceptances"),
    acceptance(proposed),
    undefined,
    {
      beforeCommit: async () => {
        if (!crossed) {
          crossed = true;
          ok(await request("volA", path(m, "delivery-reports"), report(m)));
        }
      },
    },
  );
  expect(crossed).toBe(true);
  expect(r.status).toBe(409);
  const after = await snapshot(1, before);
  const current = await mission(m.id);
  expect(current).toMatchObject({
    state: "DELIVERY_REPORTED",
    currentNeedId: "A",
  });
  expect(current.proposal).toBeUndefined();
  expect(row(after, "NEED#B").openBalance).toBe(12);
  await denied("volA", path(m, "reroute-acceptances"), {
    ...acceptance(proposed),
    version: current.version,
  });
  await denied("coord", path(m, "reroute-proposals"), {
    version: current.version,
    needId: "B",
    requirementsRevision: 1,
    reason: "Too late",
  });
  await sweep({ clock: () => Date.now() + 24 * 3600000 });
  expect((await mission(m.id)).state).toBe("DELIVERY_REPORTED");
});

test("former-site offline report arriving after reroute becomes an incident with original destination", async () => {
  const m = await collect();
  const proposed = await propose(m);
  const before = await rows(),
    payload = report(m);
  let crossed = false;
  ok(
    await request("volA", path(m, "delivery-reports"), payload, undefined, {
      beforeCommit: async () => {
        if (!crossed) {
          crossed = true;
          await accept(proposed);
        }
      },
    }),
  );
  expect(crossed).toBe(true);
  const after = await snapshot(2, before);
  expect(await mission(m.id)).toMatchObject({
    state: "IN_TRANSIT",
    currentNeedId: "B",
    attentionReason: expect.any(String),
  });
  expect(row(after, "NEED#A").inTransitQty).toBe(0);
  expect(row(after, "NEED#B").inTransitQty).toBe(12);
  const incidents = byPrefix(after, "INCIDENT");
  expect(incidents).toHaveLength(1);
  expect(Object.values(incidents[0])).toContain("A");
  expect(Object.values(incidents[0])).toContain(payload.reportedAt);
});

test.each(["DELIVERED", "RETURNED"])(
  "offline report after %s never reopens custody or releases a newer slot",
  async (state) => {
    const m = await collect(),
      payload = report(m);
    if (state === "DELIVERED")
      ok(await request("siteA", path(m, "receipts"), receipt(m)));
    else ok(await request("coord", path(m, "returns"), back(m)));
    const newer = await reserve("volA", claim(8, "L2", "C"));
    const before = await rows();
    const stamp =
      state === "RETURNED" ? "returnConfirmedAt" : "receiptConfirmedAt";
    const original = row(before, "MISSION#" + m.id)[stamp];
    expect(Date.parse(original)).toBeGreaterThan(0);
    const key = randomUUID();
    const send = () =>
      request("volA", path(m, "delivery-reports"), payload, key, {
        clock: () => Date.parse(original) + 60000,
      });
    expect(ok(await send())).toEqual(ok(await send()));
    const after = await snapshot(1, before);
    expect(row(after, "MISSION#" + m.id).state).toBe(state);
    expect(row(after, "MISSION#" + m.id)[stamp]).toBe(original);
    expect(row(after, "MEMBER#volA").activeMissionId).toBe(newer.id);
    for (const prefix of ["LOT", "NEED", "MEMBER"])
      expect(byPrefix(after, prefix)).toEqual(byPrefix(before, prefix));
    expect(byPrefix(after, "INCIDENT")).toHaveLength(
      state === "DELIVERED" ? 0 : 1,
    );
  },
);

test("a quantity discrepancy holds custody until full physical return, never silent partial receipt", async () => {
  const m = await collect();
  await denied("siteA", path(m, "receipts"), { ...receipt(m), quantity: 10 });
  await denied("siteA", path(m, "receipts"), {
    ...receipt(m),
    confirmed: false,
  });
  const before = await rows();
  ok(
    await request("siteA", path(m, "incidents"), {
      version: m.version,
      reason: "Two missing",
      actualQty: 10,
    }),
  );
  const after = await snapshot(1, before);
  const held = await mission(m.id);
  expect(held).toMatchObject({
    state: "IN_TRANSIT",
    attentionReason: expect.any(String),
  });
  expect(byPrefix(after, "INCIDENT")).toMatchObject([
    { actualQty: 10, reason: "Two missing" },
  ]);
  for (const kind of ["LOT", "NEED", "MEMBER"])
    expect(byPrefix(after, kind)).toEqual(byPrefix(before, kind));
  await denied("coord", path(held, "returns"), { ...back(held), reason: " " });
  ok(await request("coord", path(held, "returns"), back(held)));
  expect(row(await rows(), "LOT#L1")).toMatchObject({
    receivedQty: 12,
    availableQty: 12,
    inTransitQty: 0,
  });
});

test("write-offs affect only available stock, require a reason and stale edits fail", async () => {
  await reserve("volA", claim(8));
  const before = await rows(),
    version = row(before, "LOT#L1").version;
  const route = "/lots/L1/adjustments";
  const body = { version, writeOffQty: 4, reason: "Damaged before dispatch" };
  for (const overrides of [
    { writeOffQty: 5 },
    { writeOffQty: 0 },
    { reason: " " },
    { version: version - 1 },
  ])
    await denied("coord", route, { ...body, ...overrides });
  ok(await request("coord", route, body));
  await denied("coord", route, body);
  const after = await snapshot(1, before);
  expect(row(after, "LOT#L1")).toMatchObject({
    receivedQty: 12,
    availableQty: 0,
    reservedQty: 8,
    writtenOffQty: 4,
  });
  expect(byPrefix(after, "EVENT").map((e) => e.reason)).toContain(body.reason);
});

test("eligibility and reservation both enforce compatibility, window, quantity limits, and pickup deadline cap", async () => {
  const before = await rows();
  const when = Date.now();
  const end = iso(when + 60_000);
  await put({ ...row(before, "LOT#L1"), end });
  await put({ ...row(before, "MEMBER#volA"), capacity: 4 });
  await put({ ...row(before, "NEED#B"), skuId: "INCOMPATIBLE" });
  await put({ ...row(before, "NEED#C"), validUntil: iso(when - 1) });
  const list = (await board("volA")).suggestions;
  expect(list.length).toBeGreaterThan(0);
  expect(list.every((s) => s.needId === "A" && s.quantity <= 4)).toBe(true);
  for (const invalid of [claim(5), claim(4, "L1", "B"), claim(4, "L1", "C")])
    await denied("volA", "/missions", invalid);
  await denied("volA", "/missions", claim(4), undefined, undefined, {
    clock: () => when + 60000,
  });
  const m = await reserve("volA", claim(4));
  expect(m.reservationExpiresAt).toBe(end);
});
