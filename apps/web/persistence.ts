import { openDB, type IDBPObjectStore } from "idb";
import { z } from "zod";
import {
  commands,
  id,
  type Command,
  type Board,
} from "../../packages/contracts";

const timestamp = z.int().nonnegative();
const subject = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
const leaseMs = 30_000;
const maxBackoff = 120_000;
const syncFields = z.strictObject({
  attempts: z.int().positive(),
  lastAttempt: timestamp,
  nextAttempt: timestamp,
  state: z.enum(["sending", "retry", "auth", "rejected"]),
  code: z
    .string()
    .regex(/^[A-Z0-9_]{1,100}$/)
    .optional(),
});
type Sync = z.infer<typeof syncFields>;
function validTiming(s: Sync) {
  const span = s.nextAttempt - s.lastAttempt;
  return (
    span >= 0 &&
    span <= (s.state === "sending" ? leaseMs : maxBackoff) &&
    s.lastAttempt <= Date.now() + 60_000
  );
}
const syncSchema = syncFields.refine(validTiming);
export type Intent = {
  format?: 1;
  command: Command;
  path: string;
  body: Record<string, unknown>;
  key: string;
  actor: string;
  created: number;
  sync?: Sync;
};

export type Local<T> =
  { state: "ready"; value?: T } | { state: "degraded" | "recovery-required" };
const ready = <T>(value?: T): Local<T> => ({ state: "ready", value });
const degraded = { state: "degraded" } as const;
const unsafe = { state: "recovery-required" } as const;
const pendingSlot = (who: string) => "pending/" + who;
export const automaticLimit = 24 * 60 * 60 * 1000;
const envelope = z.strictObject({
  format: z.literal(1).optional(),
  actor: z.string().regex(/^[a-zA-Z0-9_-]{1,80}\/[a-zA-Z0-9_-]{1,128}$/),
  created: timestamp,
  key: z.string().regex(/^[a-zA-Z0-9_.:-]{1,128}$/),
  path: z.string(),
  command: z.enum(commandsEnum()),
  body: z.record(z.string(), z.unknown()),
  sync: syncFields.optional(),
});
function commandsEnum() {
  return Object.keys(commands) as [Command, ...Command[]];
}

// Validate route + verb against the exact command. A valid key does not
// authorize arbitrary paths, bodies or a report filed under another actor.
function matchesRoute(op: Intent) {
  const { command, path } = op;
  const [kind, resource, suffix, ...extra] = path.split("/");
  if (command === "reserve") return path === "missions";
  if (["lots", "locations", "needs"].includes(command)) return path === command;
  if (!id.safeParse(resource).success || extra.length) return false;
  if (command === "amend") return kind === "needs" && suffix === undefined;
  if (suffix !== command) return false;
  return (
    kind ===
    (command === "adjustments"
      ? "lots"
      : command === "dispositions"
        ? "incidents"
        : "missions")
  );
}
export function decode(
  raw: unknown,
  who: string,
  report: boolean,
): Local<Intent> {
  if (raw === undefined) return ready<Intent>();
  try {
    const checked = envelope.safeParse(raw);
    if (!checked.success) return unsafe;
    const op = checked.data;
    if (
      op.actor !== who ||
      !who ||
      !matchesRoute(op) ||
      report !== (op.command === "delivery-reports") ||
      (op.sync && (!report || op.format !== 1)) ||
      op.created > Date.now() + 60_000 ||
      Object.hasOwn((raw as Intent).body, "__proto__") ||
      !commands[op.command].safeParse(op.body).success
    )
      return unsafe;
    if (op.sync && !validTiming(op.sync)) {
      // Old v1 failures mixed the start of the lease with the end of
      // the request. Only recover a capped failure consistent with one
      // lease plus backoff. Never infer a different command or deadline.
      const s = op.sync,
        now = Date.now();
      const span = s.nextAttempt - s.lastAttempt;
      if (
        s.state === "sending" ||
        s.attempts < 7 ||
        s.lastAttempt < op.created ||
        s.lastAttempt > now ||
        span <= maxBackoff ||
        span > leaseMs + maxBackoff ||
        s.nextAttempt > now + maxBackoff
      )
        return unsafe;
      // Capped jitter was 90–120s. Use the latest possible failure for
      // sign-in gating, never a session from before the failure.
      s.lastAttempt = Math.min(now, s.nextAttempt - maxBackoff * 0.75);
    }
    // Keep the original payload. Parsing for validation must not normalize
    // the timestamp, reason, key, actor or destination on a legacy retry.
    return ready(op);
  } catch {
    return unsafe;
  }
}
export function availableSession(): Storage | undefined {
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
}
export function activeActor() {
  try {
    return availableSession()?.getItem("active") ?? undefined;
  } catch {
    return undefined;
  }
}
export function readPending(who: string, probe = false): Local<Intent> {
  try {
    const raw = sessionStorage.getItem(pendingSlot(who));
    if (raw !== null) {
      try {
        return decode(JSON.parse(raw), who, false);
      } catch {
        return unsafe;
      }
    }
    if (probe) {
      const key = "wr-check/" + crypto.randomUUID();
      sessionStorage.setItem(key, "1");
      const success = sessionStorage.getItem(key) === "1";
      sessionStorage.removeItem(key);
      if (!success) return degraded;
    }
    return ready<Intent>();
  } catch {
    return degraded;
  }
}
export function savePending(op: Intent): Local<Intent> {
  if (decode(op, op.actor, false).state !== "ready") return unsafe;
  const prior = readPending(op.actor);
  if (prior.state !== "ready") return prior;
  if (prior.value)
    return prior.value.key === op.key && !sameAction(prior.value, op)
      ? unsafe
      : prior;
  try {
    const key = pendingSlot(op.actor),
      raw = JSON.stringify(op);
    sessionStorage.setItem(key, raw);
    return sessionStorage.getItem(key) === raw ? ready(op) : degraded;
  } catch {
    return degraded;
  }
}
function sameAction(a: Intent, b: Intent) {
  return (
    a.actor === b.actor &&
    a.path === b.path &&
    a.command === b.command &&
    a.created === b.created &&
    a.key === b.key &&
    JSON.stringify(a.body) === JSON.stringify(b.body)
  );
}
export function clearPending(op: Intent): Local<Intent> {
  const current = readPending(op.actor);
  if (
    current.state !== "ready" ||
    !current.value ||
    !sameAction(current.value, op)
  )
    return current;
  try {
    sessionStorage.removeItem(pendingSlot(op.actor));
    return readPending(op.actor);
  } catch {
    return degraded;
  }
}

// Bound both opening and transaction completion. A blocked upgrade can
// otherwise leave the UI waiting indefinitely for another document to close.
type Store = IDBPObjectStore<unknown, [string], string, "readwrite">;
async function access<T>(
  name: string,
  fn: (store: Store) => Promise<T>,
): Promise<T> {
  let expired = false,
    abort: (() => void) | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      expired = true;
      reject(new Error("Device storage timed out"));
      try {
        abort?.();
      } catch {
        /* Transaction may already be complete. */
      }
    }, 2500);
  });
  const work = async () => {
    const db = await openDB("warmrelay", 1, {
      upgrade(d) {
        d.createObjectStore("reports");
        d.createObjectStore("instructions");
      },
    });
    try {
      if (expired) throw Error("Storage unavailable");
      const tx = db.transaction(name, "readwrite");
      abort = () => tx.abort();
      // Observe completion before any request that can synchronously throw.
      const done = tx.done;
      void done.catch(() => {});
      try {
        const result = await fn(tx.store);
        await done;
        return result;
      } catch (error) {
        try {
          tx.abort();
        } catch {
          /* Already aborted. */
        }
        throw error;
      }
    } finally {
      db.close();
    }
  };
  try {
    return await Promise.race([work(), deadline]);
  } finally {
    clearTimeout(timer);
  }
}
// A first-visit illustration can wait. Never read a different actor's payload
// into the presentation to decide this, or treat a failed probe as empty.
export async function clearForIntroduction() {
  try {
    for (let i = 0; i < sessionStorage.length; i++) {
      if (sessionStorage.key(i)?.startsWith("pending/")) return false;
    }
    return (await access("reports", (store) => store.count())) === 0;
  } catch {
    return false;
  }
}
export type Change =
  | "read"
  | "capture"
  | "manual"
  | "automatic"
  | "complete"
  | "failed"
  | "discard";
export function canReplay(op: Intent, now: number, signedInAt: number) {
  const sync = op.sync;
  if (now - op.created >= automaticLimit) return false;
  if (sync?.state === "auth") return signedInAt > sync.lastAttempt;
  if (sync?.state === "rejected") return false;
  return (sync?.nextAttempt ?? 0) <= now;
}
export function failedAttempt(
  op: Intent,
  state: "retry" | "auth" | "rejected",
  code?: string,
  now = Date.now(),
): Intent {
  const attempts = op.sync!.attempts;
  const interval = Math.min(maxBackoff, 2000 * 2 ** Math.min(6, attempts - 1));
  const jitter = Math.round(interval * (0.75 + Math.random() * 0.25));
  return {
    ...op,
    // The sending lease starts on claim. Backoff and reauthentication
    // start on failure, regardless of the time spent awaiting a response.
    sync: {
      attempts,
      state,
      code,
      lastAttempt: now,
      nextAttempt: now + jitter,
    },
  };
}
type ReportResult = { entry: Local<Intent>; send?: Intent };

async function loadReport(store: Store, who: string) {
  const raw = await store.get(who);
  // IDB can store an explicit undefined value. A successful get alone
  // cannot distinguish that damaged record from an empty slot.
  const entry =
    raw === undefined && (await store.getKey(who)) !== undefined
      ? unsafe
      : decode(raw, who, true);
  // Persist a recovered timestamp once under the same transaction so
  // repeated reads in different tabs cannot move the sign-in cutoff.
  if (
    entry.state === "ready" &&
    entry.value?.sync &&
    entry.value.sync.lastAttempt !== raw.sync.lastAttempt
  ) {
    await store.put({ ...raw, sync: entry.value.sync }, who);
  }
  return { raw, entry };
}

// Read, compare and write in ONE IndexedDB transaction. A durable 30s lease
// protects this attempt across tabs and expires if the submitting tab dies.
// Late completions are scoped to the exact key AND attempt count.
export async function outbox(
  who: string,
  change: Change = "read",
  op?: Intent,
  signedInAt = 0,
): Promise<ReportResult> {
  try {
    return await access("reports", async (store) => {
      const { entry } = await loadReport(store, who);
      if (change === "read" || entry.state !== "ready" || !op) return { entry };
      const old = entry.value,
        now = Date.now();
      if (change === "capture") {
        if (old) return { entry };
        if (decode(op, who, true).state !== "ready") return { entry: unsafe };
      } else {
        if (!old || !sameAction(old, op)) return { entry };
        const lease =
          old.sync?.state === "sending" && old.sync.nextAttempt > now;
        if (change === "complete" || change === "failed") {
          if (
            old.sync?.attempts !== op.sync?.attempts ||
            old.sync?.state !== "sending"
          )
            return { entry };
          if (change === "failed") {
            const sync = syncSchema.safeParse(op.sync);
            if (
              !sync.success ||
              sync.data.state === "sending" ||
              sync.data.lastAttempt < old.sync.lastAttempt
            )
              return { entry: degraded };
            const update = { ...old, sync: sync.data };
            await store.put(update, who);
            return { entry: ready(update) };
          }
        }
        if (change === "complete" || change === "discard") {
          if (change === "discard" && lease) return { entry };
          await store.delete(who);
          return { entry: ready<Intent>() };
        }
        if (
          lease ||
          (old.sync?.state === "auth" && signedInAt <= old.sync.lastAttempt) ||
          (change === "automatic" && !canReplay(old, now, signedInAt))
        )
          return { entry };
      }
      const attempt: Intent = {
        ...(old ?? op),
        format: 1,
        sync: {
          attempts: (old?.sync?.attempts ?? 0) + 1,
          lastAttempt: now,
          nextAttempt: now + leaseMs,
          state: "sending",
        },
      };
      if (old) await store.put(attempt, who);
      else await store.add(attempt, who);
      return { entry: ready(attempt), send: attempt };
    });
  } catch {
    return { entry: degraded };
  }
}

// Never silently delete damaged bytes. Moving them aside requires deliberate
// confirmation after the actor checked the server history with a coordinator.
export async function quarantine(who: string, report: boolean) {
  const key = "quarantine/" + who + "/" + crypto.randomUUID();
  try {
    if (report) {
      return await access("reports", async (store) => {
        const { raw, entry } = await loadReport(store, who);
        if (entry.state !== "recovery-required") return false;
        await store.add(raw, key);
        await store.delete(who);
        return true;
      });
    }
    const slot = pendingSlot(who);
    if (readPending(who).state !== "recovery-required") return false;
    const raw = sessionStorage.getItem(slot);
    if (raw === null) return false;
    sessionStorage.setItem(key, raw);
    if (sessionStorage.getItem(key) !== raw) return false;
    sessionStorage.removeItem(slot);
    return true;
  } catch {
    return false;
  }
}

const iso = z.iso.datetime(),
  count = z.int().nonnegative();
const row = { id, createdAt: iso, updatedAt: iso, version: z.int().positive() };
const buckets = {
  skuId: z.string(),
  unit: z.string(),
  reservedQty: count,
  inTransitQty: count,
};
const cachedBoard = z.object({
  format: z.literal(1).optional(),
  now: iso,
  session: z.object({
    organizationId: id,
    subject,
    role: z.literal("volunteer"),
    name: z.string(),
    activeMissionId: id,
    siteIds: z.array(id),
  }),
  lots: z
    .array(
      commands.lots.omit({ notes: true }).extend({
        ...row,
        ...buckets,
        availableQty: count,
        deliveredQty: count,
        writtenOffQty: count,
      }),
    )
    .length(1),
  needs: z
    .array(
      commands.needs.extend({
        ...row,
        ...buckets,
        confirmedAt: iso,
        validUntil: iso,
        fulfilledQty: count,
        openBalance: z.int(),
        requirementsRevision: count,
      }),
    )
    .length(1),
  locations: z.array(commands.locations.extend(row)).length(2),
  missions: z
    .array(
      z.object({
        ...row,
        lotId: id,
        currentNeedId: id,
        quantity: z.int().positive(),
        skuId: z.string(),
        volunteerName: z.string(),
        acknowledgedRequirementsRevision: count,
        state: z.enum(["IN_TRANSIT", "DELIVERY_REPORTED"]),
        reservationExpiresAt: iso,
        pickupConfirmedAt: iso,
        deliveryReportedAt: iso.optional(),
        reviewedTargetQty: count.optional(),
        reviewedEnd: iso.optional(),
        attentionReason: z.string().optional(),
      }),
    )
    .length(1),
});
export function decodeSnapshot(raw: unknown, who: string): Board | undefined {
  const parsed = cachedBoard.safeParse(raw);
  if (!parsed.success) return;
  const { session, missions, locations, lots, needs, now } = parsed.data;
  const [m] = missions,
    [l] = lots,
    [n] = needs;
  if (
    session.organizationId + "/" + session.subject !== who ||
    session.activeMissionId !== m.id ||
    m.lotId !== l.id ||
    m.currentNeedId !== n.id ||
    !locations.some(
      (x) => x.id === l.collectionPointId && x.kind === "COLLECTION",
    ) ||
    !locations.some((x) => x.id === n.receivingSiteId && x.kind === "RECEIVING")
  )
    return;
  return {
    session,
    missions,
    locations,
    lots,
    needs,
    now,
    activity: [],
    suggestions: [],
    incidents: [],
  };
}
export async function snapshot(): Promise<Board | undefined> {
  const who = activeActor();
  if (!who) return;
  try {
    const saved = await access("instructions", (store) => store.get(who));
    if (activeActor() !== who) return;
    const restored = decodeSnapshot(saved, who);
    const expected = sessionStorage.getItem("wr-instructions");
    if (restored && (!expected || expected === instructionVersion(restored)))
      return restored;
  } catch {
    /* A stale or inaccessible snapshot cannot substitute for the board. */
  }
}
export function instructionVersion(b: Board) {
  const m = b.missions.find((x) => x.id === b.session.activeMissionId);
  return b.session.role === "volunteer" && m && m.pickupConfirmedAt
    ? [
        m.id,
        m.version,
        m.currentNeedId,
        b.needs.find((n) => n.id === m.currentNeedId)?.version,
      ].join("/")
    : "none";
}
export async function cacheInstructions(who: string, b: Board) {
  const m = b.missions.find(
    (x) =>
      x.id === b.session.activeMissionId &&
      ["IN_TRANSIT", "DELIVERY_REPORTED"].includes(x.state),
  );
  return access("instructions", async (store) => {
    if (!m) return store.delete(who);
    const n = b.needs.find((x) => x.id === m.currentNeedId)!,
      l = b.lots.find((x) => x.id === m.lotId)!;
    const snapshot = {
      format: 1,
      session: b.session,
      now: b.now,
      missions: [{ ...m, proposal: undefined }],
      needs: [n],
      lots: [l],
      locations: b.locations.filter((x) =>
        [n.receivingSiteId, l.collectionPointId].includes(x.id),
      ),
    };
    const checked = decodeSnapshot(snapshot, who);
    if (!checked) throw Error("Cannot validate offline instructions");
    return store.put({ ...checked, format: 1 }, who);
  });
}
