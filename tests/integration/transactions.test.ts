import { randomUUID } from "node:crypto";
import { test, expect } from "vitest";
import {
  isolatedDrive,
  addVolunteers,
  rows,
  row,
  byPrefix,
  put,
  verify,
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
  sweep,
} from "./fixture";

isolatedDrive();
const won = (r: { status: number }) => r.status === 200;

// A saturated transactional store may explicitly ask us to retry. Drain only
// transient failures, sequentially, preserving each original operation key.
async function drain(run: Array<() => ReturnType<typeof request>>) {
  const result = await Promise.all(run.map((f) => f()));
  console.info(
    "first wave HTTP statuses",
    JSON.stringify(result.map((r) => r.status)),
  );
  for (let i = 0; i < result.length; i++) {
    for (let j = 0; j < 3 && [429, 503].includes(result[i].status); j++)
      result[i] = await run[i]();
  }
  return result;
}

test.each([
  { resource: "stock", available: 10, target: 12, expected: 10 },
  { resource: "demand", available: 12, target: 5, expected: 5 },
])(
  "20 different volunteers contend for $resource",
  async ({ available, target, expected }) => {
    const initial = await rows();
    await put({
      ...row(initial, "LOT#L1"),
      receivedQty: available,
      availableQty: available,
    });
    await put({
      ...row(initial, "NEED#A"),
      targetQty: target,
      openBalance: target,
    });
    const subjects = await addVolunteers(20);
    const before = await rows();
    const attempts = subjects.map((subject) => {
      const key = randomUUID();
      return () => request(subject, "/missions", claim(1), key);
    });
    const result = await drain(attempts);
    expect(result.filter(won)).toHaveLength(expected);
    expect(result.filter((r) => r.status === 409)).toHaveLength(20 - expected);
    const final = await snapshot(expected, before);
    expect(byPrefix(final, "MISSION")).toHaveLength(expected);
    expect(row(final, "LOT#L1").availableQty).toBe(available - expected);
    expect(row(final, "NEED#A").openBalance).toBe(target - expected);
    for (const [i, r] of result.entries()) {
      const user = row(final, "MEMBER#" + subjects[i]);
      expect(user.activeMissionId).toBe(won(r) ? ok(r).id : undefined);
    }
  },
  60000,
);

test("a stale worker finishing after a new assignment cannot clear that slot", async () => {
  const m = await reserve();
  const before = await rows();
  const clock = () => Date.parse(m.reservationExpiresAt);
  let next = "";
  await sweep({
    clock,
    beforeCommit: async () => {
      if (next) return;
      await sweep({ clock });
      next = ok(
        await request("volA", "/missions", claim(8, "L2", "C"), undefined, {
          clock,
        }),
      ).id;
    },
  });
  expect(next).toBeTruthy();
  const after = await snapshot(2, before);
  expect(row(after, "MISSION#" + m.id).state).toBe("EXPIRED");
  expect(row(after, "MEMBER#volA").activeMissionId).toBe(next);
});

test("a single volunteer cannot win two independent lots", async () => {
  const before = await rows();
  const first = randomUUID(),
    second = randomUUID();
  const result = await drain([
    () => request("volA", "/missions", claim(), first),
    () => request("volA", "/missions", claim(8, "L2", "C"), second),
  ]);
  expect(result.filter(won)).toHaveLength(1);
  expect(result.filter((r) => r.status === 409)).toHaveLength(1);
  const all = await snapshot(1, before);
  expect(byPrefix(all, "MISSION")).toHaveLength(1);
  expect(row(all, "MEMBER#volA").activeMissionId).toBe(
    ok(result.find(won)!).id,
  );
});

test("20 concurrent identical reservations yield one event and one replayable outcome", async () => {
  const key = randomUUID(),
    before = await rows();
  const result = await drain(
    Array.from(
      { length: 20 },
      () => () => request("volA", "/missions", claim(3), key),
    ),
  );
  const original = ok(result[0]);
  for (const r of result) expect(ok(r)).toEqual(original);
  expect(
    ok(
      await request(
        "volA",
        "/missions",
        { requirementsRevision: 1, quantity: 3, needId: "A", lotId: "L1" },
        key,
      ),
    ),
  ).toEqual(original);
  for (const changed of [
    claim(4),
    claim(3, "L1", "B"),
    claim(3, "L1", "A", 2),
  ]) {
    const r = await denied(
      "volA",
      "/missions",
      changed,
      "IDEMPOTENCY_KEY_REUSED",
      key,
    );
    expect(r.status).toBe(409);
  }
  const all = await snapshot(1, before);
  expect(byPrefix(all, "MISSION")).toHaveLength(1);
  expect(row(all, "LOT#L1").availableQty).toBe(9);
  expect(row(all, "NEED#A").openBalance).toBe(9);
}, 60000);

test("delayed sweep, exact boundary, duplicate workers and old reservation replay preserve the new slot", async () => {
  const key = randomUUID();
  const m = await reserve("volA", claim(), key);
  const before = await rows();
  const boundary = Date.parse(m.reservationExpiresAt);
  await sweep({ clock: () => boundary - 1 });
  expect(await rows()).toEqual(before);
  const atDeadline = { clock: () => boundary };
  const expired = await request(
    "volA",
    path(m, "pickup"),
    pickupBody(m),
    undefined,
    atDeadline,
  );
  expect(expired.status).toBe(409);
  expect(expired.body).toMatchObject({ code: "RESERVATION_EXPIRED" });
  await Promise.all([sweep(atDeadline), sweep(atDeadline)]);
  expect((await mission(m.id)).state).toBe("EXPIRED");
  const released = await snapshot(1, before);
  expect(row(released, "LOT#L1").availableQty).toBe(12);
  expect(row(released, "NEED#A").openBalance).toBe(12);
  const next = ok(
    await request(
      "volA",
      "/missions",
      claim(8, "L2", "C"),
      undefined,
      atDeadline,
    ),
  );
  await sweep(atDeadline);
  expect(
    ok(await request("volA", "/missions", claim(), key, atDeadline)).id,
  ).toBe(m.id);
  const final = await snapshot(2, before);
  expect(row(final, "MEMBER#volA").activeMissionId).toBe(next.id);
  expect(row(final, "MISSION#" + m.id).state).toBe("EXPIRED");
});

test.each(["pickup", "expiry"])(
  "stale snapshots straddling expiry, %s commits first",
  async (winner) => {
    const m = await reserve();
    const baseline = await rows(),
      when = Date.parse(m.reservationExpiresAt);
    let crossed = false;
    const pick = (beforeCommit?: () => Promise<void>) =>
      request("volA", path(m, "pickup"), pickupBody(m), undefined, {
        clock: () => when - 1,
        beforeCommit,
      });
    const expire = (beforeCommit?: () => Promise<void>) =>
      sweep({ clock: () => when, beforeCommit });
    if (winner === "pickup") {
      // Discovery has returned a candidate and the worker has evaluated it,
      // but the other valid transaction now commits before the worker.
      await expire(async () => {
        if (!crossed) {
          crossed = true;
          ok(await pick());
        }
      });
    } else {
      const response = await pick(async () => {
        if (!crossed) {
          crossed = true;
          await expire();
        }
      });
      expect(response.status).toBe(409);
    }
    expect(crossed).toBe(true);
    await sweep({ clock: () => when + 3600000 });
    const all = await snapshot(1, baseline);
    const collected = winner === "pickup";
    expect(row(all, "MISSION#" + m.id).state).toBe(
      collected ? "IN_TRANSIT" : "EXPIRED",
    );
    expect(row(all, "LOT#L1").availableQty).toBe(collected ? 0 : 12);
    expect(row(all, "NEED#A").inTransitQty).toBe(collected ? 12 : 0);
    if (collected)
      await denied("volA", path(m, "cancel"), {
        version: (await mission(m.id)).version,
      });
  },
);

test.each(["receipts", "returns"])(
  "duplicate %s and terminal alternatives never change quantities twice",
  async (action) => {
    const m = await collect();
    const key = randomUUID(),
      before = await rows();
    const send = () =>
      action === "receipts"
        ? request("siteA", path(m, action), receipt(m), key)
        : request("coord", path(m, action), back(m), key);
    const result = await drain([send, send, send]);
    for (const r of result) expect(ok(r)).toEqual(ok(result[0]));
    const t = await mission(m.id);
    expect(t.state).toBe(action === "receipts" ? "DELIVERED" : "RETURNED");
    await denied("siteA", path(t, "receipts"), receipt(t));
    await denied("coord", path(t, "returns"), back(t));
    const all = await snapshot(1, before);
    expect(row(all, "LOT#L1").availableQty).toBe(
      action === "receipts" ? 0 : 12,
    );
    expect(row(all, "NEED#A").openBalance).toBe(action === "receipts" ? 0 : 12);
  },
);

test("receipt vs full return leaves exactly one terminal event", async () => {
  const m = await collect();
  const before = await rows();
  const first = randomUUID(),
    second = randomUUID();
  const result = await drain([
    () => request("siteA", path(m, "receipts"), receipt(m), first),
    () => request("coord", path(m, "returns"), back(m), second),
  ]);
  expect(result.filter(won)).toHaveLength(1);
  expect(result.filter((r) => r.status === 409)).toHaveLength(1);
  const all = await snapshot(1, before);
  const delivered = won(result[0]);
  expect(row(all, "MISSION#" + m.id).state).toBe(
    delivered ? "DELIVERED" : "RETURNED",
  );
  expect(row(all, "LOT#L1").availableQty).toBe(delivered ? 0 : 12);
  expect(row(all, "NEED#A").openBalance).toBe(delivered ? 0 : 12);
});

test("actor membership revoked between read and commit cannot authorize a reservation", async () => {
  let revoked = false;
  const before = await rows();
  const user = row(before, "MEMBER#volA");
  const revokedUser = { ...user, active: false, version: user.version + 1 };
  const r = await request("volA", "/missions", claim(), undefined, {
    beforeCommit: async () => {
      if (!revoked) {
        revoked = true;
        await put(revokedUser);
      }
    },
  });
  expect(revoked).toBe(true);
  expect([401, 403]).toContain(r.status);
  expect(await rows()).toEqual(
    before.map((x) => (x.SK === user.SK ? revokedUser : x)),
  );
});

test("site authority revoked between read and receipt cannot release a slot", async () => {
  const m = await collect();
  const before = await rows();
  const user = row(before, "MEMBER#siteA");
  const revokedUser = { ...user, siteIds: ["B"], version: user.version + 1 };
  let revoked = false;
  const r = await request("siteA", path(m, "receipts"), receipt(m), undefined, {
    beforeCommit: async () => {
      if (!revoked) {
        revoked = true;
        await put(revokedUser);
      }
    },
  });
  expect(revoked).toBe(true);
  expect([403, 404]).toContain(r.status);
  expect(await rows()).toEqual(
    before.map((x) => (x.SK === user.SK ? revokedUser : x)),
  );
  verify(await rows());
});

test("a transient interrupted commit cannot consume the key or create a partial mission", async () => {
  const before = await rows(),
    key = randomUUID();
  const error = await request("volA", "/missions", claim(), key, {
    beforeCommit: async () => {
      throw Object.assign(new Error("temporary fault, do not expose"), {
        name: "InjectedPreCommitFailure",
      });
    },
  });
  expect(error.status).toBe(503);
  expect(error.body).toMatchObject({
    retryable: true,
    code: "SERVICE_TEMPORARILY_UNAVAILABLE",
  });
  expect(JSON.stringify(error.body)).not.toContain("temporary fault");
  expect(await rows()).toEqual(before);
  const original = ok(await request("volA", "/missions", claim(), key));
  const later = { clock: () => Date.now() + 31 * 24 * 3600000 };
  expect(ok(await request("volA", "/missions", claim(), key, later))).toEqual(
    original,
  );
  await snapshot(1, before);
});
