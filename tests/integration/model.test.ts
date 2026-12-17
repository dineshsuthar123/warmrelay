import { randomUUID } from "node:crypto";
import { test, expect } from "vitest";
import * as fc from "fast-check";
import {
  isolatedDrive,
  rows,
  byPrefix,
  row,
  request,
  ok,
  claim,
  verify,
  sweep,
  iso,
} from "./fixture";
isolatedDrive();

// Model each inspected blanket as an individual token. No persisted quantity,
// suggestion, state or version is used to decide the next legal command.
type Stage = "shelf" | "held" | "carried" | "reported" | "accepted";
type Blanket = { lotId: string; stage: Stage; needId?: string };
const histories = await fc.sample(
  fc
    .shuffledSubarray(
      [
        "cancel",
        "expire",
        "return",
        "reroute",
        "receipt",
        "reported receipt",
        "reported return",
      ] as const,
      { minLength: 7, maxLength: 7 },
    )
    .chain((order) =>
      fc.tuple(
        ...order.map((end) =>
          fc.record({
            end: fc.constant(end),
            west: fc.boolean(),
            siteB: fc.boolean(),
            volB: fc.boolean(),
            quantity: fc.integer({ min: 1, max: 3 }),
          }),
        ),
      ),
    ),
  { seed: 20261217, numRuns: 3 },
);

test.each(histories.map((history, index) => ({ index, history })))(
  "compare every generated transition and replay to an independent item model, run $index",
  async ({ index, history }) => {
    const inventory: Blanket[] = Array.from({ length: 20 }, (_, i) => ({
      lotId: i < 12 ? "L1" : "L2",
      stage: "shelf",
    }));
    let now = Date.now(),
      events = 0;
    async function compare(
      id: string,
      state: string,
      subject: string,
      needId: string,
      q: number,
    ) {
      const all = await rows();
      verify(all);
      expect(byPrefix(all, "EVENT")).toHaveLength(events);
      expect(byPrefix(all, "IDEMPOTENCY")).toHaveLength(events);
      const active = ["RESERVED", "IN_TRANSIT", "DELIVERY_REPORTED"].includes(
        state,
      );
      expect(row(all, "MEMBER#" + subject).activeMissionId).toBe(
        active ? id : undefined,
      );
      const m = row(all, "MISSION#" + id);
      expect(m).toMatchObject({ state, currentNeedId: needId, quantity: q });
      const count = (list: Blanket[], ...stages: Stage[]) =>
        list.filter((item) => stages.includes(item.stage)).length;
      for (const lot of ["L1", "L2"]) {
        const items = inventory.filter((b) => b.lotId === lot);
        expect(row(all, "LOT#" + lot)).toMatchObject({
          availableQty: count(items, "shelf"),
          reservedQty: count(items, "held"),
          inTransitQty: count(items, "carried", "reported"),
          deliveredQty: count(items, "accepted"),
        });
      }
      for (const need of ["A", "B", "C"]) {
        const items = inventory.filter((b) => b.needId === need);
        expect(row(all, "NEED#" + need)).toMatchObject({
          openBalance: (need === "C" ? 8 : 12) - items.length,
          fulfilledQty: count(items, "accepted"),
          inTransitQty: count(items, "carried", "reported"),
          reservedQty: count(items, "held"),
        });
      }
      return m;
    }
    for (const step of history) {
      let lotId = step.west ? "L2" : "L1";
      const subject = step.volB ? "volB" : "volA";
      let needId = step.siteB ? "B" : "A";
      const available = () =>
        inventory.filter((b) => b.lotId === lotId && b.stage === "shelf");
      if (!available().length) lotId = step.west ? "L1" : "L2";
      const q = Math.min(available().length, step.quantity);
      const bundle = available().slice(0, q);
      let id = "",
        version = 0;
      async function action(actor: string, path: string, body: object) {
        const key = randomUUID();
        const send = () =>
          request(actor, path, body, key, { clock: () => now });
        const result = ok(await send());
        expect(ok(await send())).toEqual(result);
        version++;
        events++;
        return result;
      }
      const move = (stage: Stage, state: string) => {
        for (const b of bundle)
          Object.assign(b, {
            stage,
            needId: stage === "shelf" ? undefined : needId,
          });
        return compare(id, state, subject, needId, q);
      };
      id = (await action(subject, "/missions", claim(q, lotId, needId))).id;
      const path = "/missions/" + id + "/";
      await move("held", "RESERVED");
      if (step.end === "cancel") {
        await action(subject, path + "cancel", { version });
        await move("shelf", "CANCELLED");
        continue;
      }
      if (step.end === "expire") {
        now += 16 * 60000;
        await sweep({ clock: () => now });
        await sweep({ clock: () => now });
        events++;
        await move("shelf", "EXPIRED");
        continue;
      }
      await action(subject, path + "pickup", {
        version,
        requirementsRevision: 1,
      });
      await move("carried", "IN_TRANSIT");
      if (step.end === "reroute") {
        await action("coord", path + "reroute-proposals", {
          version,
          needId: "C",
          requirementsRevision: 1,
          reason: "Confirmed alternate",
        });
        const pending = await move("carried", "IN_TRANSIT");
        await action(subject, path + "reroute-acceptances", {
          version,
          proposalId: pending.proposal.id,
        });
        needId = "C";
        await move("carried", "IN_TRANSIT");
      }
      if (step.end.startsWith("reported")) {
        await action(subject, path + "delivery-reports", {
          version,
          needId,
          reportedAt: iso(now),
        });
        await move("reported", "DELIVERY_REPORTED");
      }
      if (step.end.endsWith("return")) {
        await action("coord", path + "returns", {
          version,
          confirmed: true,
          reason: "All returned to origin",
        });
        await move("shelf", "RETURNED");
      } else {
        await action("coord", path + "receipts", {
          version,
          confirmed: true,
          reason: "Counted at destination",
        });
        await move("accepted", "DELIVERED");
      }
    }
    console.info("model run", index, "verified events", events);
  },
  60000,
);
