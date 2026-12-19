import { randomUUID } from "node:crypto";
import { test, expect, vi } from "vitest";
import { Transaction } from "../../services/api/store";
import * as store from "../../services/api/store";
import {
  isolatedDrive,
  amend,
  reserve,
  collect,
  receipt,
  back,
  mission,
  request,
  path,
  ok,
  rows,
  snapshot,
  pickupBody,
  board,
} from "./fixture";

isolatedDrive();

async function commitBeforeActivity(commit: () => Promise<unknown>) {
  const query = store.rows;
  let pending = true;
  const spy = vi.spyOn(store, "rows").mockImplementation(async function <
    K extends keyof store.Records,
  >(kind: K, limit?: number) {
    if (kind === "EVENT" && pending) {
      pending = false;
      await commit();
    }
    return query(kind, limit);
  });
  try {
    const view = await board();
    expect(pending).toBe(false);
    return view;
  } finally {
    spy.mockRestore();
  }
}

test("a receipt committed after totals were read cannot appear alongside older custody", async () => {
  const m = await collect();
  const view = await commitBeforeActivity(async () =>
    ok(await request("siteA", path(m, "receipts"), receipt(m))),
  );
  expect(
    view.activity.some((e) => e.command === "receipts" && e.missionId === m.id),
  ).toBe(true);
  expect(view.missions[0].state).toBe("DELIVERED");
  expect(view.lots.find((l) => l.id === m.lotId)!.inTransitQty).toBe(0);
});

test("a concurrent amendment cannot show a zero target beside 12 requested", async () => {
  const view = await commitBeforeActivity(() => amend(0));
  expect(view.activity.some((e) => e.command === "amend")).toBe(true);
  expect(view.needs.find((n) => n.id === "A")).toMatchObject({
    targetQty: 0,
    openBalance: 0,
  });
  expect(view.suggestions.some((s) => s.needId === "A")).toBe(false);
});

test("a concurrent write-off is reflected in available stock and suggestions", async () => {
  const view = await commitBeforeActivity(async () =>
    ok(
      await request("coord", "/lots/L2/adjustments", {
        version: 1,
        writeOffQty: 1,
        reason: "Damaged before dispatch",
      }),
    ),
  );
  expect(view.activity.some((e) => e.command === "adjustments")).toBe(true);
  expect(view.lots.find((l) => l.id === "L2")).toMatchObject({
    availableQty: 7,
    writtenOffQty: 1,
  });
  expect(
    view.suggestions.filter((s) => s.lotId === "L2").map((s) => s.quantity),
  ).toEqual([7, 7, 7]);
});

test("a newly recorded location is visible with its creation event", async () => {
  const view = await commitBeforeActivity(async () =>
    ok(
      await request("coord", "/locations", {
        kind: "COLLECTION",
        name: "New hub",
        instructions: "",
        start: new Date(Date.now() - 60000).toISOString(),
        end: new Date(Date.now() + 3600000).toISOString(),
      }),
    ),
  );
  expect(view.activity.some((e) => e.command === "locations")).toBe(true);
  expect(view.locations.some((p) => p.name === "New hub")).toBe(true);
});

// Force one request to commit in the precise gap after an older reader got
// its mission + operation but before it could discover the rest of the keys.
// Both requests use the real SDK and table, including the delayed read.
test.each(["receipts", "returns", "pickup"])(
  "same-key %s replays when another request commits between dependency reads",
  async (action) => {
    const m = action === "pickup" ? await reserve() : await collect();
    const key = randomUUID();
    const before = await rows();
    const send = () =>
      request(
        action === "pickup"
          ? "volA"
          : action === "receipts"
            ? "siteA"
            : "coord",
        path(m, action),
        action === "pickup"
          ? pickupBody(m)
          : action === "receipts"
            ? receipt(m)
            : back(m),
        key,
      );
    let winner: ReturnType<typeof ok> | undefined;
    const load = Transaction.prototype.load;
    const spy = vi
      .spyOn(Transaction.prototype, "load")
      .mockImplementationOnce(async function (
        this: Transaction,
        ...keys: string[]
      ) {
        await load.apply(this, keys);
        winner = ok(await send());
      });
    try {
      const delayed = await send();
      expect(winner).toBeDefined();
      expect(ok(delayed)).toEqual(winner);
    } finally {
      spy.mockRestore();
    }
    await snapshot(1, before);
    expect((await mission(m.id)).version).toBe(m.version + 1);
  },
);
