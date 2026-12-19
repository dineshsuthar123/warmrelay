import { randomUUID } from "node:crypto";
import { test, expect, vi } from "vitest";
import { Transaction } from "../../services/api/store";
import {
  incidentSchema,
  type Incident,
  type Mission,
} from "../../packages/contracts";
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
  back,
  reserve,
  report,
  pickupBody,
  accept,
  propose,
  put,
  handle,
} from "./fixture";

isolatedDrive();

const disposition = (i: Incident) => "/incidents/" + i.id + "/dispositions";
const review = (i: Incident, m: Mission) => ({
  version: i.version,
  missionVersion: m.version,
  evidenceId: i.evidence!.id,
  reason:
    "Recount confirmed the full bundle. The loose blankets were inside the second bag.",
});
async function statement(m: Mission, actor = "siteA", actualQty = 9) {
  ok(
    await request(actor, path(m, "incidents"), {
      version: m.version,
      actualQty,
      reason: "Private count by " + actor,
    }),
  );
  return mission(m.id);
}
function physical(all: Awaited<ReturnType<typeof rows>>) {
  return ["LOT", "NEED", "MISSION", "MEMBER"].flatMap((k) => byPrefix(all, k));
}

test("an ambiguous legacy confirmation cannot be selected by guessing one of two matching events", async () => {
  const { i, m } = await confirmed();
  const all = await rows();
  const { confirmationEventId, ...legacy } = row(all, "MISSION#" + m.id);
  await put(legacy);
  const event = row(all, "EVENT#" + i.evidence!.at + "#" + confirmationEventId);
  const id = randomUUID();
  await put({ ...event, id, SK: "EVENT#" + event.at + "#" + id });
  const [visible] = (await board()).incidents;
  expect(visible.evidence).toBeUndefined();
  for (const evidenceId of [confirmationEventId, id])
    await denied(
      "coord",
      disposition(i),
      { ...review(i, m), evidenceId },
      "CONFIRMATION_REQUIRED",
    );
  expect((await board()).incidents[0].status).toBe("OPEN");
});

test("a report based on a revised reservation preserves its statement without advancing a later pickup", async () => {
  const reserved = await statement(await reserve(), "volA");
  expect(reserved.version).toBeGreaterThan(1);
  ok(await request("volA", path(reserved, "pickup"), pickupBody(reserved)));
  const before = await board();
  const op = report(reserved),
    key = randomUUID();
  const send = () =>
    request("volA", path(reserved, "delivery-reports"), op, key);
  const result = ok(await send());
  expect(result.outcome).toBe("INCIDENT");
  expect(ok(await send())).toEqual(result);
  const after = await board();
  expect(after.incidents).toHaveLength(2);
  expect(
    after.incidents.find((x) => x.command === "delivery-reports"),
  ).toMatchObject({ reportedAt: op.reportedAt, status: "OPEN" });
  expect(after.missions[0].state).toBe("IN_TRANSIT");
  expect(after.lots).toEqual(before.lots);
  expect(after.needs).toEqual(before.needs);
  expect((await board("volA")).session.activeMissionId).toBe(reserved.id);
});

test("a role change during an incident read cannot return the private projection", async () => {
  const { i } = await confirmed();
  const actor = row(await rows(), "MEMBER#coord");
  const load = Transaction.prototype.load;
  const spy = vi
    .spyOn(Transaction.prototype, "load")
    .mockImplementationOnce(async function (
      this: Transaction,
      ...keys: string[]
    ) {
      await load.apply(this, keys);
      // Bypass a version bump to exercise the explicit role and scope check.
      await put({ ...actor, role: "receiving", siteIds: ["A"] });
    });
  try {
    const result = await request("coord", "/incidents/" + i.id);
    expect(result.status).toBe(403);
    expect(JSON.stringify(result.body)).not.toContain(i.reason);
  } finally {
    spy.mockRestore();
  }
});

test("a foreign confirmation or operation cannot authorize a disposition or its replay", async () => {
  const { i, m } = await confirmed();
  const key = randomUUID();
  const before = await rows();
  const event = row(before, "EVENT#" + i.evidence!.at + "#" + i.evidence!.id);
  for (const change of [{ organizationId: "other" }, { campaignId: "other" }]) {
    await put({ ...event, ...change });
    await denied("coord", disposition(i), review(i, m), "NOT_FOUND", key);
  }
  await put(event);
  ok(await request("coord", disposition(i), review(i, m), key));
  const operation = row(await rows(), "IDEMPOTENCY#coord#dispositions#" + key);
  await put({ ...operation, campaignId: "other" });
  await denied("coord", disposition(i), review(i, m), "NOT_FOUND", key);
  await denied(
    "coord",
    "/operations/dispositions/" + key,
    undefined,
    "NOT_FOUND",
  );
});
async function confirmed() {
  const m = await statement(await collect());
  ok(await request("siteA", path(m, "receipts"), receipt(m)));
  const i = (await board()).incidents[0];
  return { i, m: await mission(m.id) };
}

test("two original counts stay separate through receipt and individual dispositions; only one duplicate commits", async () => {
  const m = await statement(await statement(await collect()), "coord", 0);
  const open = (await board()).incidents;
  expect(open).toHaveLength(2);
  expect(open.map((i) => i.actualQty).sort()).toEqual([0, 9]);
  for (const i of open) {
    expect(incidentSchema.parse(i)).toEqual(i);
    expect(i).toMatchObject({
      status: "OPEN",
      version: 1,
      missionId: m.id,
      reportedNeedId: "A",
      currentNeedId: "A",
      canReview: true,
    });
    expect(i.evidence).toBeUndefined();
    expect((await request("coord", "/incidents/" + i.id)).body).toEqual(i);
    await denied(
      "coord",
      disposition(i),
      {
        version: 1,
        missionVersion: m.version,
        evidenceId: i.id,
        reason: "I read the note",
      },
      "CONFIRMATION_REQUIRED",
    );
  }
  const page = await handle({
    method: "GET",
    subject: "coord",
    path: "/api/v1/incidents",
    query: { limit: "1" },
  });
  expect(page.body).toEqual({ items: [open[0]], nextCursor: "1" });
  const initial = await rows();
  ok(await request("siteA", path(m, "receipts"), receipt(m)));
  const after = await board();
  expect(after.missions[0].attentionReason).toContain("2 incidents");
  expect(after.incidents.map((i) => i.status)).toEqual(["OPEN", "OPEN"]);
  expect(byPrefix(await rows(), "INCIDENT")).toEqual(
    byPrefix(initial, "INCIDENT"),
  );
  // The coordinator can address her own statement, but never her own custody.
  const self = after.incidents.find((i) => i.actor === "Mira")!;
  const other = after.incidents.find((i) => i.actor === "Leela")!;
  expect(self.evidence).toMatchObject({
    quantity: 12,
    actor: "Leela",
    command: "receipts",
  });
  const body = review(self, after.missions[0]);
  const key = randomUUID();
  const route = disposition(self);
  await denied(
    "coord",
    route,
    { ...body, missionVersion: m.version },
    "INCIDENT_CHANGED",
  );
  await denied("coord", route, { ...body, version: 2 }, "INCIDENT_CHANGED");
  await denied(
    "coord",
    route,
    { ...body, evidenceId: self.id },
    "CONFIRMATION_REQUIRED",
  );
  await denied("coord", route, { ...body, reason: "   " }, "INVALID_INPUT");
  await denied(
    "coord",
    route,
    { ...body, actor: "Mira", quantity: 9 },
    "INVALID_INPUT",
  );
  const before = await rows();
  const responses = await Promise.all(
    Array.from({ length: 4 }, () => request("coord", route, body, key)),
  );
  const winner = ok(responses[0]);
  expect(winner).toEqual({
    id: self.id,
    command: "dispositions",
    outcome: "RESOLVED",
  });
  for (const r of responses) expect(ok(r)).toEqual(winner);
  expect(ok(await request("coord", "/operations/dispositions/" + key))).toEqual(
    winner,
  );
  await denied(
    "coord",
    route,
    { ...body, reason: "Changed review" },
    "IDEMPOTENCY_KEY_REUSED",
    key,
  );
  await denied("coord", route, body, "INCIDENT_CHANGED");
  const records = await snapshot(1, before);
  expect(physical(records)).toEqual(physical(before));
  const resolved = (await board()).incidents.find((i) => i.id === self.id)!;
  expect(resolved).toEqual({
    ...self,
    version: 2,
    status: "RESOLVED",
    review: {
      actor: "Mira",
      at: expect.any(String),
      evidenceId: body.evidenceId,
      reason: body.reason,
    },
  });
  expect(
    byPrefix(records, "EVENT").find((e) => e.command === "dispositions"),
  ).toMatchObject({
    incidentId: self.id,
    missionId: m.id,
    actorSubject: "coord",
    reason: body.reason,
    version: 2,
    status: "RESOLVED",
    evidenceId: body.evidenceId,
    at: resolved.review!.at,
  });
  expect((await board()).missions[0].attentionReason).toContain("1 incident");
  const compete = await Promise.all(
    [0, 1].map(() =>
      request("coord", disposition(other), review(other, after.missions[0])),
    ),
  );
  expect(compete.map((r) => r.status).sort()).toEqual([200, 409]);
  const done = await board();
  expect(done.missions[0].attentionReason).toBeUndefined();
  expect(done.incidents.every((i) => i.status === "RESOLVED")).toBe(true);
  expect(physical(await snapshot(2, before))).toEqual(physical(before));
});

test("a contradictory report after a full return can reference that earlier evidence without changing a newer slot", async () => {
  const m = await collect();
  const original = report(m);
  ok(await request("coord", path(m, "returns"), back(m)));
  const newer = await reserve();
  ok(await request("volA", path(m, "delivery-reports"), original));
  const i = (await board()).incidents[0];
  expect(i).toMatchObject({
    actor: "Asha",
    status: "OPEN",
    command: "delivery-reports",
    reportedAt: original.reportedAt,
    reportedNeedId: "A",
    currentNeedId: "A",
    evidence: { actor: "Mira", command: "returns", quantity: 12 },
  });
  expect(Date.parse(i.evidence!.at)).toBeLessThanOrEqual(Date.parse(i.at));
  const before = await rows();
  const body = {
    ...review(i, await mission(m.id)),
    reason:
      "Staff counted all 12 at the hub. The earlier device report names the intended drop only.",
  };
  ok(await request("coord", disposition(i), body));
  const after = await snapshot(1, before);
  expect(physical(after)).toEqual(physical(before));
  expect(row(after, "MEMBER#volA").activeMissionId).toBe(newer.id);
  const done = await board();
  expect(done.incidents[0].status).toBe("RESOLVED");
  expect(
    done.missions.find((x) => x.id === m.id)?.attentionReason,
  ).toBeUndefined();
});

test("former destination, current destination and public preview never expose statements or review notes", async () => {
  const m = await collect();
  const a = await statement(m);
  const b = await accept(await propose(a));
  ok(await request("siteB", path(b, "receipts"), receipt(b)));
  ok(await request("volA", path(m, "delivery-reports"), report(m)));
  const data = await board();
  expect(data.incidents).toHaveLength(2);
  for (const i of data.incidents) {
    expect(i).toMatchObject({
      reportedNeedId: "A",
      currentNeedId: "B",
      evidence: { command: "receipts", actor: "Kabir" },
    });
    ok(await request("coord", disposition(i), review(i, data.missions[0])));
  }
  const i = data.incidents[0];
  for (const actor of ["siteA", "siteB", "volA", "volB"]) {
    await denied(actor, "/incidents", undefined, "FORBIDDEN");
    await denied(actor, "/incidents/" + i.id, undefined, "FORBIDDEN");
    await denied(actor, "/incidents/guessed", undefined, "FORBIDDEN");
    await denied(
      actor,
      disposition(i),
      review(i, data.missions[0]),
      "FORBIDDEN",
    );
    const view = await board(actor);
    expect(view.incidents).toEqual([]);
    expect(view.missions).toHaveLength(
      actor === "siteB" || actor === "volA" ? 1 : 0,
    );
    expect(JSON.stringify(view)).not.toMatch(
      /Private count|loose blankets|dispositions|confirmationEventId/,
    );
  }
  const preview = await request(undefined, "/public/demo");
  expect(preview.status).toBe(200);
  expect(preview.body.incidents).toEqual([]);
  expect(JSON.stringify(preview.body)).not.toMatch(
    /Private count|loose blankets|dispositions|volA|Asha|Mira|Kabir|Leela/,
  );
  expect((await request(undefined, "/incidents")).status).toBe(401);
});

test("foreign partition, guessed IDs, promotion of the assignee, partial coordinator scope and revoked replay fail closed", async () => {
  const { i, m } = await confirmed();
  const source = await rows();
  const payload = review(i, m);
  const id = "foreign";
  await put({
    ...row(source, "INCIDENT#" + i.id),
    SK: "INCIDENT#" + id,
    id,
    PK: "ORG#foreign",
    organizationId: "foreign",
  });
  for (const target of ["guessed", id]) {
    await denied("coord", "/incidents/" + target, undefined, "NOT_FOUND");
    await denied(
      "coord",
      "/incidents/" + target + "/dispositions",
      payload,
      "NOT_FOUND",
    );
  }
  const assigned = row(source, "MEMBER#volA");
  await put({
    ...assigned,
    role: "coordinator",
    version: assigned.version + 1,
  });
  expect((await board("volA")).incidents[0].canReview).toBe(false);
  await denied("volA", disposition(i), payload, "FORBIDDEN");
  const key = randomUUID();
  ok(await request("coord", disposition(i), payload, key));
  const actor = row(source, "MEMBER#coord");
  for (const change of [
    { role: "coordinator", siteIds: ["A"] },
    { role: "receiving", siteIds: ["A"] },
    { active: false },
  ]) {
    await put({ ...actor, ...change, version: actor.version + 1 });
    await denied("coord", "/incidents", undefined, "FORBIDDEN");
    await denied(
      "coord",
      "/operations/dispositions/" + key,
      undefined,
      "FORBIDDEN",
    );
    await denied("coord", disposition(i), payload, "FORBIDDEN", key);
  }
});

test.each(["reviewer", "evidence", "mission"])(
  "disposition transaction guards the %s until commit",
  async (dependency) => {
    const { i, m } = await confirmed();
    const before = await rows();
    const key = randomUUID();
    const response = await request("coord", disposition(i), review(i, m), key, {
      beforeCommit: async () => {
        if (dependency === "reviewer") {
          // Even a scope change without a version bump invalidates the decision.
          await put({ ...row(before, "MEMBER#coord"), siteIds: ["A"] });
        } else if (dependency === "evidence") {
          const event = row(
            before,
            "EVENT#" + i.evidence!.at + "#" + i.evidence!.id,
          );
          await put({ ...event, quantity: event.quantity - 1 });
        } else await statement(m, "siteA", 8);
      },
    });
    expect(response.body.code).toBe(
      {
        reviewer: "FORBIDDEN",
        evidence: "CONFIRMATION_REQUIRED",
        mission: "INCIDENT_CHANGED",
      }[dependency],
    );
    const after = await rows();
    expect(row(after, "INCIDENT#" + i.id)).toEqual(
      row(before, "INCIDENT#" + i.id),
    );
    expect(
      byPrefix(after, "IDEMPOTENCY").some((x) => x.SK.endsWith("#" + key)),
    ).toBe(false);
    expect(
      byPrefix(after, "EVENT").some((x) => x.command === "dispositions"),
    ).toBe(false);
  },
);
