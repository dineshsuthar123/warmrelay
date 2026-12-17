import { test, expect, vi } from "vitest";
import { BatchWriteCommand } from "@aws-sdk/lib-dynamodb";
import { db, table } from "../../services/api/store";
import * as api from "../../services/api/index";
import {
  isolatedDrive,
  collect,
  rows,
  row,
  byPrefix,
  snapshot,
  path,
  mission,
  ok,
  board,
  denied,
  request,
  receipt,
  reserve,
  claim,
  put,
  handle,
  sweep,
  iso,
} from "./fixture";

isolatedDrive();

// Batch only synthetic history on the disposable local table. Keep emulator
// requests short enough for the contention tests running alongside them.
async function insert(
  count: number,
  record: (index: number) => Record<string, unknown>,
) {
  const name = table();
  expect(name).toMatch(/^WarmRelayTest[0-9a-f-]{36}$/);
  expect(process.env.DYNAMODB_ENDPOINT).toBe("http://127.0.0.1:8000");
  for (let i = 0; i < count; i += 25) {
    const requests = Array.from(
      { length: Math.min(25, count - i) },
      (_, offset) => ({
        PutRequest: { Item: record(i + offset) },
      }),
    );
    const result = await db().send(
      new BatchWriteCommand({ RequestItems: { [name]: requests } }),
    );
    expect(result.UnprocessedItems?.[name] ?? []).toHaveLength(0);
  }
}

test("500 missions reconcile; 501 block interactive totals and detail while the last-page reservation still expires", async () => {
  const m = await reserve();
  const template = row(await rows(), "MISSION#" + m.id);
  const closed = (index: number) => {
    // Sort before the real assignment regardless of its generated ID.
    const id = "-historical-" + index;
    return { ...template, id, SK: "MISSION#" + id, state: "CANCELLED" };
  };
  await insert(499, closed);
  const full = await board();
  expect(full.missions).toHaveLength(500);
  expect(full.lots.find((l) => l.id === "L1")!.reservedQty).toBe(12);
  await put(closed(499));
  const before = await rows();
  for (const route of [
    "/board",
    "/missions/" + m.id,
    "/incidents",
    "/lots",
    "/public/demo",
  ]) {
    const r = await request(
      route === "/public/demo" ? undefined : "coord",
      route,
    );
    expect(r.status).toBe(503);
    expect(r.body).toMatchObject({
      code: "WORKSPACE_LIMIT",
      retryable: false,
      requestId: expect.any(String),
    });
    expect(r.body).not.toHaveProperty("lots");
    expect(r.body).not.toHaveProperty("items");
  }
  expect(await rows()).toEqual(before);
  const now = Date.parse(m.reservationExpiresAt);
  expect(await sweep({ clock: () => now })).toEqual({
    candidates: 1,
    released: 1,
  });
  const after = await snapshot(1, before);
  expect(byPrefix(after, "MISSION")).toHaveLength(501);
  expect(row(after, "MISSION#" + m.id).state).toBe("EXPIRED");
  expect(row(after, "LOT#L1").availableQty).toBe(12);
  expect(row(after, "NEED#A").openBalance).toBe(12);
}, 30000);

test("the 500 incident limit is independent of handoff count and never clips the maintenance metric", async () => {
  const m = await collect();
  ok(
    await request("siteA", path(m, "incidents"), {
      version: m.version,
      actualQty: 9,
      reason: "Separate bags",
    }),
  );
  const first = byPrefix(await rows(), "INCIDENT")[0];
  const historical = (index: number) => {
    const id = "synthetic-" + index;
    return { ...first, id, SK: "INCIDENT#" + id };
  };
  await insert(499, historical);
  const full = await board();
  expect(full.missions).toHaveLength(1);
  expect(full.incidents).toHaveLength(500);
  expect(full.missions[0].attentionReason).toContain("500 incidents");
  await put(historical(499));
  const blocked = await request("coord", "/incidents/" + first.id);
  expect(blocked.status).toBe(503);
  expect(blocked.body).toMatchObject({
    code: "WORKSPACE_LIMIT",
    retryable: false,
  });
  const metrics = vi.spyOn(api, "metrics");
  try {
    expect(await sweep()).toEqual({ candidates: 0, released: 0 });
    expect(metrics).toHaveBeenLastCalledWith({ UnresolvedIncidents: 501 });
  } finally {
    metrics.mockRestore();
  }
}, 30000);

test("authoritative evidence for legacy and new rows survives clipping and same-time confirmations for other missions", async () => {
  const first = await collect("volA", claim(6));
  const second = await collect("volB", claim(6));
  const now = Date.now() + 3000;
  for (const m of [first, second]) {
    ok(
      await request("siteA", path(m, "incidents"), {
        version: m.version,
        actualQty: 4,
        reason: "Only four in the first bag",
      }),
    );
    ok(
      await request(
        "siteA",
        path(m, "receipts"),
        receipt(await mission(m.id)),
        undefined,
        { clock: () => now },
      ),
    );
  }
  const before = await rows();
  const { confirmationEventId, ...legacyMission } = row(
    before,
    "MISSION#" + first.id,
  );
  await put(legacyMission);
  const { missionVersion, ...legacyIncident } = byPrefix(
    before,
    "INCIDENT",
  ).find((i) => i.missionId === first.id)!;
  await put(legacyIncident);
  await insert(501, (index) => {
    const at = iso(now + index + 1);
    const id = "recent-" + index;
    return {
      PK: "ORG#demo",
      SK: "EVENT#" + at + "#" + id,
      organizationId: "demo",
      campaignId: "winter",
      id,
      at,
      actor: "Mira",
      command: "locations",
      message: "added a collection point",
    };
  });
  const projection = await board();
  expect(projection.activity).toHaveLength(60);
  expect(projection.activity.every((a) => a.id.startsWith("recent-"))).toBe(
    true,
  );
  const tail = await handle({
    method: "GET",
    subject: "coord",
    path: "/api/v1/activity",
    query: { cursor: "490", limit: "50" },
  });
  expect(tail.body.items).toHaveLength(10);
  expect(tail.body.items.at(-1).id).toBe("recent-1");
  expect(tail.body.nextCursor).toBeUndefined();
  const old = projection.incidents.find((i) => i.missionId === first.id)!;
  const current = projection.incidents.find((i) => i.missionId === second.id)!;
  expect(old.at).toEqual(legacyIncident.at);
  expect(old).not.toHaveProperty("createdAt");
  expect(old.evidence).toMatchObject({
    id: confirmationEventId,
    quantity: 6,
    at: iso(now),
  });
  expect(current.evidence!.id).not.toBe(confirmationEventId);
  for (const [i, other] of [
    [old, current],
    [current, old],
  ]) {
    const route = "/incidents/" + i.id + "/dispositions";
    const payload = {
      version: i.version,
      missionVersion: (await mission(i.missionId)).version,
      evidenceId: i.evidence!.id,
      reason: "The remaining two were in the second bag.",
    };
    await denied(
      "coord",
      route,
      { ...payload, evidenceId: other.evidence!.id },
      "CONFIRMATION_REQUIRED",
    );
    ok(await request("coord", route, payload));
  }
  expect((await board()).incidents.map((i) => i.status)).toEqual([
    "RESOLVED",
    "RESOLVED",
  ]);
  const stored = row(await rows(), legacyIncident.SK);
  expect(stored).toMatchObject({
    ...legacyIncident,
    status: "RESOLVED",
    version: 2,
  });
  expect(stored).not.toHaveProperty("createdAt");
}, 30000);

test("one expiry failure does not strand independent candidates or claim a successful sweep", async () => {
  const first = await reserve("volA", claim(6));
  const second = await reserve("volB", claim(6));
  const clock = () =>
    Math.max(...[first, second].map((m) => Date.parse(m.reservationExpiresAt)));
  const before = await rows();
  const due = byPrefix(before, "MISSION");
  const log = vi.spyOn(console, "warn").mockImplementation(() => {});
  const metrics = vi.spyOn(api, "metrics");
  let attempts = 0;
  try {
    await expect(
      sweep({
        clock,
        beforeCommit: async () => {
          if (++attempts === 1)
            throw new Error("Injected private details must stay out of logs");
        },
      }),
    ).rejects.toThrow("Expiry failed for 1 of 2 candidates. Released 1.");
    expect(log).toHaveBeenCalledWith(
      JSON.stringify({
        command: "expire",
        missionId: due[0].id,
        error: "Error",
      }),
    );
    expect(JSON.stringify(log.mock.calls)).not.toContain("private details");
    expect(metrics).toHaveBeenCalledWith({
      ExpiryCandidateFailures: 1,
      ExpiredReservations: 1,
    });
    const after = await snapshot(1, before);
    expect(byPrefix(after, "MISSION").map((m) => m.state)).toEqual([
      "RESERVED",
      "EXPIRED",
    ]);
    expect(await sweep({ clock })).toEqual({ candidates: 1, released: 1 });
    expect(await sweep({ clock })).toEqual({ candidates: 0, released: 0 });
    expect(
      byPrefix(await snapshot(2, before), "MISSION").every(
        (m) => m.state === "EXPIRED",
      ),
    ).toBe(true);
  } finally {
    log.mockRestore();
    metrics.mockRestore();
  }
});

test("a broken active slot surfaces as a candidate failure and is never repaired by expiry", async () => {
  const m = await reserve();
  const actor = row(await rows(), "MEMBER#volA");
  const damaged = { ...actor, activeMissionId: "wrong-mission" };
  await put(damaged);
  const before = await rows();
  try {
    await expect(
      sweep({ clock: () => Date.parse(m.reservationExpiresAt) }),
    ).rejects.toThrow("Expiry failed for 1 of 1 candidates. Released 0.");
    expect(await rows()).toEqual(before);
  } finally {
    await put(actor);
  }
});

test("maintenance counts each open statement after physical receipt and decreases only after disposition", async () => {
  let m = await collect();
  for (const actualQty of [8, 9]) {
    ok(
      await request("siteA", path(m, "incidents"), {
        version: m.version,
        reason: "Check the missing bundle",
        actualQty,
      }),
    );
    m = await mission(m.id);
  }
  ok(await request("siteA", path(m, "receipts"), receipt(m)));
  expect((await mission(m.id)).attentionReason).toBeUndefined();
  const metrics = vi.spyOn(api, "metrics");
  try {
    await sweep();
    expect(metrics).toHaveBeenLastCalledWith({ UnresolvedIncidents: 2 });
    const data = await board();
    const i = data.incidents[0];
    ok(
      await request("coord", "/incidents/" + i.id + "/dispositions", {
        version: i.version,
        missionVersion: data.missions[0].version,
        evidenceId: i.evidence!.id,
        reason: "All blankets counted after the separate bag arrived.",
      }),
    );
    await sweep();
    expect(metrics).toHaveBeenLastCalledWith({ UnresolvedIncidents: 1 });
  } finally {
    metrics.mockRestore();
  }
});
