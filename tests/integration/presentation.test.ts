import {
  projectBoard,
  receiptEdge,
} from "../../apps/web/experience/projectBoard";
import { expect, test } from "vitest";
import {
  alternate,
  coverage,
  totals,
  decisions,
  proposalStatus,
  tasks,
} from "../../apps/web/presentation";
import { lot, need, row } from "../../packages/domain";
import type { Board, Mission } from "../../packages/contracts";
const now = "2026-12-17T06:00:00.000Z";
const times = {
  start: "2026-12-17T05:00:00.000Z",
  end: "2026-12-18T05:00:00.000Z",
};
function drive(): Board {
  const lots = [
    lot("L1", now, {
      collectionPointId: "north",
      accepted: true,
      notes: "",
      receivedQty: 20,
      ...times,
    }),
  ];
  const needs = ["A", "B", "C"].map((id) =>
    need(id, now, {
      receivingSiteId: id,
      ...times,
      validUntil: times.end,
      instructions: "",
      status: "OPEN",
      urgency: "NORMAL",
      targetQty: id === "C" ? 8 : 12,
    }),
  );
  return {
    now,
    lots,
    needs,
    locations: ["north", "A", "B", "C"].map((id) => ({
      ...row(id, now),
      name: id,
      kind: id === "north" ? "COLLECTION" : "RECEIVING",
      instructions: "",
      ...times,
    })),
    session: {
      organizationId: "demo",
      subject: "coord",
      role: "coordinator",
      name: "Mira",
      siteIds: [],
    },
    missions: [],
    activity: [],
    incidents: [],
    suggestions: [],
  };
}
test("zero target and historical excess do not invent current commitments", () => {
  const n = {
    reservedQty: 2,
    inTransitQty: 3,
    fulfilledQty: 12,
    targetQty: 10,
    openBalance: -7,
  };
  expect(coverage(n)).toEqual({
    unassigned: 0,
    totalExcess: 7,
    historicalExcess: 2,
    activeExcess: 5,
    commitment: 5,
  });
  expect(coverage({ ...n, openBalance: -17, targetQty: 0 })).toMatchObject({
    historicalExcess: 12,
    activeExcess: 5,
    totalExcess: 17,
  });
  expect(
    coverage({ ...n, reservedQty: 0, inTransitQty: 0, openBalance: -2 }),
  ).toMatchObject({ historicalExcess: 2, activeExcess: 0 });
});
test("ready follows both operational windows and the available ledger never counts alternatives", () => {
  const b = drive();
  b.suggestions = Array(6).fill({ lotId: "L1", needId: "A", quantity: 12 });
  expect(totals(b)).toMatchObject({
    requested: 32,
    available: 20,
    ready: 20,
    unassigned: 32,
  });
  b.locations[0].end = now;
  expect(totals(b)).toMatchObject({ available: 20, ready: 0 });
  b.locations[0].end = times.end;
  b.lots[0].end = now;
  expect(totals(b).ready).toBe(0);
});
test("scoped statements split a shared lot across two volunteers and two sites", () => {
  const b = drive();
  b.lots[0].availableQty = 8;
  b.lots[0].inTransitQty = 12;
  b.missions = ["A", "B"].map((id, i) => ({
    ...row(id, now),
    quantity: i ? 5 : 7,
    lotId: "L1",
    currentNeedId: id,
    state: i ? "DELIVERY_REPORTED" : "IN_TRANSIT",
    volunteerName: i ? "Ravi" : "Asha",
    acknowledgedRequirementsRevision: 1,
    reservationExpiresAt: times.end,
    skuId: b.lots[0].skuId,
  }));
  for (const [i, q] of [7, 5].entries()) {
    b.needs[i].inTransitQty = q;
    b.needs[i].openBalance -= q;
  }
  expect(totals(b)).toMatchObject({
    moving: 7,
    reported: 5,
    available: 8,
    unassigned: 20,
  });
  b.session.role = "receiving";
  b.missions = b.missions.slice(1);
  b.needs = b.needs.slice(1, 2);
  expect(totals(b)).toMatchObject({
    moving: 0,
    reported: 5,
    available: undefined,
    requested: 12,
  });
  b.session.role = "volunteer";
  expect(totals(b).received).toBe(0);
});
test("destination eligibility includes site, request, revision-independent time and product rules", () => {
  const b = drive(),
    [a, n, c] = b.needs,
    l = b.lots[0];
  const why = () => alternate(b, l, n, a, 12);
  expect(why()).toBe("");
  expect(alternate(b, l, c, a, 12)).toContain("8 of 12");
  n.status = "PAUSED";
  expect(why()).toBe("Paused");
  n.status = "OPEN";
  b.locations[2].end = now;
  expect(why()).toMatch(/operating/);
  b.locations[2].end = times.end;
  n.validUntil = now;
  expect(why()).toMatch(/expired/);
  n.validUntil = times.end;
  n.unit = "pack";
  expect(why()).toMatch(/Different/);
});
test("a proposed site stays actionable only while the original request, space and deadline still hold", () => {
  const b = drive();
  const m: Mission = {
    ...row("M", now),
    quantity: 12,
    lotId: "L1",
    currentNeedId: "A",
    state: "IN_TRANSIT",
    volunteerName: "Ravi",
    acknowledgedRequirementsRevision: 1,
    reservationExpiresAt: now,
    skuId: b.lots[0].skuId,
    proposal: {
      id: "p",
      needId: "B",
      originalNeedId: "A",
      requirementsRevision: b.needs[1].requirementsRevision,
      expiresAt: times.end,
      proposedAt: now,
      reason: "Full capacity",
    },
  };
  b.missions = [m];
  const status = () => proposalStatus(b, tasks(b)[0])?.problem;
  const next = () => decisions(b, tasks(b))[0];
  expect(status()).toBe("");
  expect(next().actor).toBe("Ravi");
  b.needs[1].openBalance = 5;
  expect(status()).toMatch(/5 of 12/);
  expect(next().actor).toBe("Coordinator");
  b.needs[1].openBalance = 12;
  b.needs[1].requirementsRevision++;
  expect(status()).toMatch(/request changed/);
  expect(next().reasons).toContain(status());
  m.proposal!.expiresAt = now;
  expect(status()).toBe("Proposal expired");
  expect(next().reasons).not.toContain("Proposal outstanding");
  expect(m.currentNeedId).toBe("A");
});
test("terminal conflicts count once, never as active custody", () => {
  const b = drive();
  b.missions = [
    {
      ...row("M", now),
      quantity: 12,
      lotId: "L1",
      currentNeedId: "A",
      state: "DELIVERED",
      volunteerName: "Asha",
      acknowledgedRequirementsRevision: 1,
      reservationExpiresAt: now,
      skuId: b.lots[0].skuId,
    } satisfies Mission,
  ];
  b.incidents = ["i", "j"].map(
    (id) =>
      ({ id, missionId: "M", status: "OPEN" }) as Board["incidents"][number],
  );
  expect(decisions(b, tasks(b))).toHaveLength(1);
  expect(totals(b).moving).toBe(0);
});

test("projection pins a grouped destination without leaking personal data or transferring a commitment", () => {
  const b = drive();
  b.locations.push({ ...b.locations[3], name: "Fourth place", id: "D" });
  b.needs.push({ ...b.needs[2], id: "D", receivingSiteId: "D" });
  const m: Mission = {
    ...row("M", now),
    quantity: 8,
    lotId: "L1",
    currentNeedId: "C",
    state: "IN_TRANSIT",
    volunteerName: "Private holder",
    acknowledgedRequirementsRevision: 1,
    reservationExpiresAt: now,
    skuId: b.lots[0].skuId,
    proposal: {
      id: "p",
      needId: "D",
      originalNeedId: "C",
      requirementsRevision: 1,
      expiresAt: times.end,
      proposedAt: now,
      reason: "Private reason",
    },
  };
  b.missions.push(m);
  const before = structuredClone(b);
  const { scene, anchors, grouped } = projectBoard(b, {
    task: tasks(b)[0],
    branch: "proposed",
    queued: true,
    uncertain: false,
    pending: false,
    finalStitch: 0,
  });
  expect(grouped).toBe(true);
  expect(scene.accepted).not.toEqual(scene.proposed);
  expect(scene.highlight).toBe(scene.proposed);
  expect(anchors.find((a) => a.slot === scene.proposed)?.title).toBe(
    "Fourth place",
  );
  expect(anchors.find((a) => a.slot === "Bundle")?.caption).toBe(
    "Saved on device",
  );
  expect(JSON.stringify(scene)).not.toMatch(/Private|Fourth place|Mira/);
  expect(b).toEqual(before);
});
test("the final stitch requires the same identity, a confirmed transition and a new matching receipt event", () => {
  const b = drive();
  b.missions.push({
    ...row("M", now),
    quantity: 12,
    lotId: "L1",
    currentNeedId: "A",
    state: "IN_TRANSIT",
    volunteerName: "Volunteer",
    acknowledgedRequirementsRevision: 1,
    reservationExpiresAt: now,
    skuId: b.lots[0].skuId,
  });
  const next = structuredClone(b);
  Object.assign(next.missions[0], {
    state: "DELIVERED",
    receiptConfirmedAt: now,
  });
  expect(receiptEdge(b, next)).toBeUndefined();
  const event = {
    id: "E",
    missionId: "M",
    actor: "C",
    at: now,
    command: "receipts",
    message: "confirmed",
  };
  next.activity.push(event);
  expect(receiptEdge(b, next)).toEqual(event);
  expect(receiptEdge(next, next)).toBeUndefined();
  expect(receiptEdge({ ...b, activity: [event] }, next)).toBeUndefined();
  expect(
    receiptEdge({ ...b, session: { ...b.session, subject: "other" } }, next),
  ).toBeUndefined();
  for (const change of [
    { missionId: "other" },
    { command: "returns" },
    { at: times.end },
  ]) {
    expect(
      receiptEdge(b, { ...next, activity: [{ ...event, ...change }] }),
    ).toBeUndefined();
  }
});
