import { randomUUID } from "node:crypto";
import { test, expect, vi } from "vitest";
import { Transaction } from "../../services/api/store";
import * as store from "../../services/api/store";
import {
  isolatedDrive,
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

test("a receipt committed after totals were read cannot appear alongside older custody", async () => {
  const m = await collect();
  const query = store.rows;
  let pending = true;
  const spy = vi.spyOn(store, "rows").mockImplementation(async function <
    K extends keyof store.Records,
  >(kind: K, limit?: number) {
    if (kind === "EVENT" && pending) {
      pending = false;
      ok(await request("siteA", path(m, "receipts"), receipt(m)));
    }
    return query(kind, limit);
  });
  try {
    const view = await board();
    expect(
      view.activity.some(
        (e) => e.command === "receipts" && e.missionId === m.id,
      ),
    ).toBe(true);
    expect(view.missions[0].state).toBe("DELIVERED");
    expect(view.lots.find((l) => l.id === m.lotId)!.inTransitQty).toBe(0);
  } finally {
    spy.mockRestore();
  }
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
