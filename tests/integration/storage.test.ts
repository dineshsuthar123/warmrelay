import { afterEach, describe, expect, it, vi } from "vitest";
import {
  automaticLimit,
  canReplay,
  clearPending,
  decode,
  decodeSnapshot,
  failedAttempt,
  outbox,
  quarantine,
  readPending,
  savePending,
  snapshot,
  type Intent,
} from "../../apps/web/persistence";
import { allowedHash, board, cacheReady, send } from "../../apps/web/data";
import {
  board as projection,
  collect,
  isolatedDrive,
  propose,
  request,
  rows,
  snapshot as verifyLedger,
  reserve as hold,
  pickupBody,
} from "./fixture";

const who = "demo/volA";
const reserve: Intent = {
  actor: who,
  command: "reserve",
  path: "missions",
  key: crypto.randomUUID(),
  body: { quantity: 2, lotId: "L1", needId: "A", requirementsRevision: 1 },
  created: Date.now(),
};
const original: Intent = {
  actor: who,
  command: "delivery-reports",
  path: "missions/9ae6/delivery-reports",
  key: crypto.randomUUID(),
  body: { version: 3, needId: "A", reportedAt: new Date().toISOString() },
  created: Date.now(),
};
afterEach(() => vi.unstubAllGlobals());
function session() {
  const records = new Map<string, string>();
  const storage = {
    getItem: (key: string) => records.get(key) ?? null,
    setItem: (key: string, value: string) => records.set(key, value),
    removeItem: (key: string) => records.delete(key),
  };
  vi.stubGlobal("sessionStorage", storage);
  vi.stubGlobal("window", { sessionStorage: storage });
  return { records, storage };
}

describe("stored command validation", () => {
  it("retains the exact legacy action and versioned action", () => {
    for (const action of [original, reserve]) {
      for (const candidate of [action, { ...action, format: 1 }]) {
        expect(decode(candidate, who, action === original)).toStrictEqual({
          state: "ready",
          value: candidate,
        });
      }
    }
    const review: Intent = {
      ...reserve,
      actor: "demo/coord",
      command: "dispositions",
      path: "incidents/incident_1/dispositions",
      body: {
        version: 1,
        missionVersion: 3,
        evidenceId: "E1",
        reason: "  Exact original note  ",
      },
    };
    expect(decode(review, review.actor, false)).toStrictEqual({
      state: "ready",
      value: review,
    });
  });
  it("rejects schema drift, forged actors, altered commands and unsafe routes", () => {
    for (const change of [
      { format: 2 },
      { actor: "demo/volB" },
      { command: "pickup" },
      { path: "missions/a/delivery-reports?redirect=1" },
      { path: "missions/../delivery-reports" },
      { path: "missions/a/delivery-reports/" },
      { path: "missions//delivery-reports" },
      { path: "lots/a/delivery-reports" },
      { body: { ...original.body, confirmed: true } },
      { body: { ...original.body, reportedAt: "invalid" } },
      { key: "" },
      { created: Number.NaN },
      { created: Date.now() + 120_000 },
      { format: 1, sync: { state: "sending" } },
      {
        format: 1,
        sync: { state: "retry", attempts: 0, lastAttempt: 1, nextAttempt: 0 },
      },
      {
        format: 1,
        sync: {
          state: "retry",
          attempts: 1,
          lastAttempt: 1,
          nextAttempt: Number.MAX_SAFE_INTEGER,
        },
      },
      {
        body: JSON.parse(
          JSON.stringify(original.body).replace("{", '{"__proto__":{},'),
        ),
      },
    ]) {
      expect(decode({ ...original, ...change }, who, true)).toStrictEqual({
        state: "recovery-required",
      });
    }
    expect(decode(reserve, who, true).state).toBe("recovery-required");
    expect(decode(original, who, false).state).toBe("recovery-required");
    expect(decode(undefined, who, true)).toEqual({ state: "ready" });
  });
  it("limits timing recovery to identifiable capped failures of the same report", () => {
    const now = Date.now();
    const sync = {
      state: "retry",
      attempts: 7,
      lastAttempt: now - 20_000,
      nextAttempt: now + 119_700,
    };
    const affected = { ...original, created: now - 600_000, format: 1, sync };
    expect(decode(affected, who, true).state).toBe("ready");
    expect(sync.nextAttempt - sync.lastAttempt).toBe(139_700);
    for (const change of [
      { format: undefined },
      { path: "missions/../delivery-reports" },
      { body: { ...original.body, version: -1 } },
      { actor: "demo/volB" },
      { created: now },
      { sync: { ...sync, attempts: 6 } },
      { sync: { ...sync, state: "sending" } },
      { sync: { ...sync, lastAttempt: now - 31_000 } },
      { sync: { ...sync, nextAttempt: now + 125_000 } },
      { sync: { ...sync, nextAttempt: sync.lastAttempt - 1 } },
      { sync: { ...sync, code: "bad code" } },
    ]) {
      expect(decode({ ...affected, ...change }, who, true)).toEqual({
        state: "recovery-required",
      });
    }
  });
  it("only restores allowlisted internal views after login", () => {
    for (const route of [
      "#/mission/M-1",
      "#/need/A",
      "#/incident/abc",
      "#/location/H1",
      "#/board",
      "#/map",
    ]) {
      expect(allowedHash(route)).toBe(route);
    }
    for (const route of [
      null,
      "//evil.example",
      "#/mission/../",
      "#/map?next=https://evil.example",
      "#/need/x%2F1",
      "#/need/",
    ]) {
      expect(allowedHash(route)).toBe("");
    }
  });
});

describe("pending online command", () => {
  it("cannot overwrite or clear a different action; storage is partitioned by actor", () => {
    session();
    const later = { ...reserve, key: crypto.randomUUID() };
    expect(savePending(reserve)).toMatchObject({
      state: "ready",
      value: reserve,
    });
    expect(savePending(later)).toMatchObject({ value: reserve });
    const altered = { ...reserve, body: { ...reserve.body, quantity: 3 } };
    expect(savePending(altered).state).toBe("recovery-required");
    expect(clearPending(altered)).toMatchObject({ value: reserve });
    expect(readPending("demo/volB").state).toBe("ready");
    expect(readPending("demo/volB")).not.toHaveProperty("value", reserve);
    expect(clearPending(later)).toMatchObject({ value: reserve });
    expect(clearPending(reserve)).toStrictEqual({
      state: "ready",
      value: undefined,
    });
  });
  it("preserves malformed bytes and mismatched actors until deliberate quarantine", async () => {
    const { records } = session();
    for (const raw of [
      "",
      "{broken",
      "null",
      JSON.stringify({ ...reserve, actor: "demo/volB" }),
    ]) {
      const slot = "pending/" + who;
      records.set(slot, raw);
      expect(readPending(who)).toStrictEqual({ state: "recovery-required" });
      expect(savePending(reserve)).toStrictEqual({
        state: "recovery-required",
      });
      expect(clearPending(reserve)).toStrictEqual({
        state: "recovery-required",
      });
      expect(records.get(slot)).toBe(raw);
      expect(await quarantine(who, false)).toBe(true);
      expect(records.has(slot)).toBe(false);
      expect(
        [...records.entries()].find(
          ([key, v]) => key.startsWith("quarantine/" + who + "/") && v === raw,
        ),
      ).toBeTruthy();
    }
  });
  it("never treats quota denial, silent write failure or blocked reads as empty and healthy", () => {
    const { storage } = session();
    storage.setItem = () => {
      throw new DOMException("out of space", "QuotaExceededError");
    };
    expect(readPending(who, true).state).toBe("degraded");
    expect(savePending(reserve).state).toBe("degraded");
    storage.setItem = () => new Map();
    expect(savePending(reserve).state).toBe("degraded");
    storage.getItem = () => {
      throw new DOMException("blocked", "SecurityError");
    };
    expect(savePending(reserve).state).toBe("degraded");
    expect(readPending(who).state).toBe("degraded");
  });
});

describe("foreground retry policy", () => {
  const now = original.created;
  const leased: Intent = {
    ...original,
    format: 1,
    sync: {
      state: "sending",
      attempts: 1,
      lastAttempt: now,
      nextAttempt: now + 30000,
    },
  };
  it("honors the lease, retry backoff with jitter, and 24h age boundary", () => {
    expect(canReplay(leased, now, 0)).toBe(false);
    expect(canReplay(leased, now + 30000, 0)).toBe(true);
    expect(canReplay(original, now + automaticLimit - 1, 0)).toBe(true);
    expect(canReplay(original, now + automaticLimit, 0)).toBe(false);
    for (const attempts of [1, 2, 4, 8, 32]) {
      const updated = failedAttempt(
        { ...leased, sync: { ...leased.sync!, attempts } },
        "retry",
        "UNAVAILABLE",
        now,
      );
      const expected = Math.min(120000, 2000 * 2 ** (attempts - 1));
      const due = updated.sync!.nextAttempt;
      expect(due - now).toBeGreaterThanOrEqual(expected * 0.75);
      expect(due - now).toBeLessThanOrEqual(expected);
      expect(canReplay(updated, due - 1, 0)).toBe(false);
      expect(canReplay(updated, due, 0)).toBe(true);
      expect(updated).toMatchObject(original);
    }
  });
  it("requires a new sign-in for authentication failure and operator review for rejection", () => {
    const auth = failedAttempt(leased, "auth", "LOGIN", now);
    const rejected = failedAttempt(
      leased,
      "rejected",
      "DESTINATION_CHANGED",
      now,
    );
    expect(canReplay(auth, now + 120000, now)).toBe(false);
    expect(canReplay(auth, now + 120000, now + 1)).toBe(true);
    expect(canReplay(rejected, now + 120000, now + 1)).toBe(false);
    expect(canReplay(auth, now + automaticLimit, now + 1)).toBe(false);
  });
});

describe("storage failures alongside actual volunteer data", () => {
  isolatedDrive();
  it("preserves a legacy pickup through a lost acknowledgement and retries one persisted transition", async () => {
    session();
    vi.stubGlobal("location", { hostname: "127.0.0.1" });
    const held = await hold();
    const before = await rows();
    const legacy: Intent = {
      ...reserve,
      key: crypto.randomUUID(),
      command: "pickup",
      path: "missions/" + held.id + "/pickup",
      body: pickupBody(held),
    };
    const attempts: string[] = [];
    vi.stubGlobal("fetch", async (url: string, options: RequestInit) => {
      if (url === "/auth.json")
        return Response.json({ session: true, login: "/__local" });
      const headers = new Headers(options.headers);
      const key = headers.get("Idempotency-Key") ?? undefined;
      const result = await request(
        "volA",
        url.slice("/api/v1".length),
        options.body ? JSON.parse(String(options.body)) : undefined,
        key,
      );
      if (key) {
        expect(headers.get("X-Expected-Actor")).toBe(who);
        attempts.push(key);
        if (attempts.length === 1 && result.status === 200)
          throw TypeError("response interrupted");
      }
      return Response.json(result.body, { status: result.status });
    });
    vi.resetModules();
    const api = await import("../../apps/web/data");
    expect(savePending(legacy)).toMatchObject({
      state: "ready",
      value: legacy,
    });
    await expect(api.send(legacy)).rejects.toThrow("response interrupted");
    const retry = readPending(who);
    if (retry.state !== "ready" || !retry.value)
      throw Error("Missing recovery action");
    expect(retry.value).toStrictEqual(legacy);
    await expect(api.send(retry.value)).resolves.toMatchObject({
      id: held.id,
      command: "pickup",
    });
    expect(attempts).toEqual([legacy.key, legacy.key]);
    expect(clearPending(legacy)).toEqual({ state: "ready" });
    await verifyLedger(1, before);
  });
  it("preserves an HTTP authentication failure even if the gateway returns an empty body", async () => {
    vi.stubGlobal("location", { hostname: "127.0.0.1" });
    vi.stubGlobal("fetch", async (url: string) =>
      url === "/auth.json"
        ? Response.json({ session: true, login: "/__local" })
        : new Response(null, { status: 401 }),
    );
    vi.resetModules();
    const api = await import("../../apps/web/data");
    await expect(api.send(original)).rejects.toMatchObject({ status: 401 });
  });
  it("keeps the successful API board usable when indexedDB.open throws and blocks replay under another session", async () => {
    session();
    vi.stubGlobal("location", { hostname: "127.0.0.1" });
    vi.stubGlobal("indexedDB", {
      open() {
        throw new DOMException("blocked", "SecurityError");
      },
    });
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      calls.push(url);
      if (url === "/auth.json")
        return Response.json({ session: true, login: "/__local" });
      const result = await request(
        url.endsWith("/session") ? "volB" : "volA",
        url.slice("/api/v1".length),
      );
      return Response.json(result.body, { status: result.status });
    });
    const data = await board();
    expect(data.session).toMatchObject({ subject: "volA", role: "volunteer" });
    expect(data.suggestions.length).toBeGreaterThan(0);
    expect(await cacheReady(who)).toBe(false);
    expect(await outbox(who)).toStrictEqual({ entry: { state: "degraded" } });
    expect(await snapshot()).toBeUndefined();
    await expect(send(original)).rejects.toMatchObject({
      status: 401,
      code: "LOGIN",
    });
    expect(calls).toEqual(["/auth.json", "/api/v1/board", "/api/v1/session"]);
  });
  it("restores a real collected handoff with the accepted destination only, excluding unrelated records", async () => {
    const mission = await propose(await collect());
    const b = await projection("volA");
    const m = b.missions.find((x) => x.id === mission.id)!;
    const l = b.lots.find((x) => x.id === m.lotId)!;
    const n = b.needs.find((x) => x.id === m.currentNeedId)!;
    const legacy = {
      session: b.session,
      missions: [m],
      lots: [l],
      needs: [n],
      now: b.now,
      locations: b.locations.filter(
        (x) => x.id === l.collectionPointId || x.id === n.receivingSiteId,
      ),
      activity: [],
      suggestions: [],
    };
    expect(m.proposal).toBeDefined();
    for (const saved of [legacy, { ...legacy, format: 1 }]) {
      const result = decodeSnapshot(saved, who);
      expect(result?.missions[0]).toMatchObject({
        id: mission.id,
        currentNeedId: "A",
        state: "IN_TRANSIT",
      });
      expect(result?.missions[0]).not.toHaveProperty("proposal");
      expect(result?.activity).toEqual([]);
      expect(result?.incidents).toEqual([]);
      expect(result?.suggestions).toEqual([]);
      expect(decodeSnapshot(saved, "demo/volB")).toBeUndefined();
      expect(decodeSnapshot({ ...saved, locations: [] }, who)).toBeUndefined();
      expect(
        decodeSnapshot(
          { ...saved, missions: [{ ...m, state: "RESERVED" }] },
          who,
        ),
      ).toBeUndefined();
      expect(
        decodeSnapshot(
          { ...saved, missions: [{ ...m, currentNeedId: "B" }] },
          who,
        ),
      ).toBeUndefined();
    }
  });
});
