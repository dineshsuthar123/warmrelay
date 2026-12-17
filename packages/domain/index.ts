import type { Lot, Need, Mission, Location, Input } from "../contracts/index";

export class Problem extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    detail: string,
  ) {
    super(detail);
  }
}
export function requireThat(
  ok: unknown,
  code: string,
  detail: string,
  status = 409,
): asserts ok {
  if (!ok) throw new Problem(status, code, detail);
}
export const asISO = (epoch: number) => new Date(epoch).toISOString();
export const row = (id: string, now: string) => ({
  id,
  createdAt: now,
  updatedAt: now,
  version: 1,
});
export const blanket = { skuId: "STANDARD_BLANKET", unit: "ITEM" };
export const lot = (id: string, now: string, input: Input<"lots">): Lot => ({
  ...row(id, now),
  ...blanket,
  ...input,
  availableQty: input.receivedQty,
  reservedQty: 0,
  inTransitQty: 0,
  deliveredQty: 0,
  writtenOffQty: 0,
});
export const need = (id: string, now: string, input: Input<"needs">): Need => ({
  ...row(id, now),
  ...blanket,
  ...input,
  confirmedAt: now,
  requirementsRevision: 1,
  openBalance: input.targetQty,
  reservedQty: 0,
  inTransitQty: 0,
  fulfilledQty: 0,
});
export function checkWindow(x: {
  start: string;
  end: string;
  validUntil?: string;
}) {
  requireThat(
    Date.parse(x.start) < Date.parse(x.end) &&
      (!x.validUntil || Date.parse(x.validUntil) > Date.parse(x.start)),
    "INVALID_WINDOW",
    "Closing time and request validity must follow opening time.",
    422,
  );
}
export function open(t: number, x: { start: string; end: string }) {
  return Date.parse(x.start) <= t && t < Date.parse(x.end);
}
export function canSend(t: number, l: Lot, loc: Location) {
  return l.accepted && open(t, l) && open(t, loc);
}
export function canReceive(t: number, n: Need, loc: Location) {
  return (
    n.status === "OPEN" &&
    open(t, n) &&
    open(t, loc) &&
    Date.parse(n.confirmedAt) <= t &&
    t < Date.parse(n.validUntil)
  );
}
export const compatible = (l: Lot, n: Need) =>
  l.skuId === n.skuId && l.unit === n.unit;
export const collected = (m: Mission) =>
  m.state === "IN_TRANSIT" || m.state === "DELIVERY_REPORTED";
export const active = (m: Mission) => collected(m) || m.state === "RESERVED";
export function deadline(t: number, ends: string[]) {
  const min = Number(process.env.RESERVATION_MINUTES ?? 15);
  if (!Number.isInteger(min) || min < 1 || min > 120)
    throw new Error("Invalid reservation duration");
  return asISO(Math.min(t + min * 60_000, ...ends.map(Date.parse)));
}
export function checkNeed(
  t: number,
  n: Need,
  loc: Location,
  revision: number,
  min: number,
) {
  requireThat(
    revision === n.requirementsRevision,
    "NEED_REQUIRES_REVIEW",
    "The request has changed. Review the latest requirements.",
  );
  requireThat(
    canReceive(t, n, loc),
    "NEED_REQUIRES_REVIEW",
    "This request or its receiving window is no longer open.",
  );
  requireThat(
    n.openBalance >= min,
    "NEED_CAPACITY_CHANGED",
    min
      ? "The site can no longer accept this quantity. Choose a different match."
      : "More blankets are committed than requested. Cancel or contact the coordinator.",
  );
}

export function suggest(
  t: number,
  lots: Lot[],
  needs: Need[],
  locations: Location[],
  capacity = 10000,
) {
  const byId = new Map(locations.map((x) => [x.id, x]));
  const available = lots
    .filter(
      (l) =>
        l.availableQty > 0 && canSend(t, l, byId.get(l.collectionPointId)!),
    )
    .sort((a, b) => a.id.localeCompare(b.id));
  const accepting = needs
    .filter(
      (n) =>
        n.openBalance > 0 && canReceive(t, n, byId.get(n.receivingSiteId)!),
    )
    .sort(
      (a, b) =>
        a.urgency.localeCompare(b.urgency) ||
        Date.parse(a.end) - Date.parse(b.end) ||
        Date.parse(a.confirmedAt) - Date.parse(b.confirmedAt) ||
        a.id.localeCompare(b.id),
    );
  const matches = [];
  for (const n of accepting)
    for (const l of available) {
      if (!compatible(l, n)) continue;
      const quantity = Math.min(capacity, l.availableQty, n.openBalance);
      if (quantity > 0) matches.push({ lotId: l.id, needId: n.id, quantity });
      if (matches.length === 500) return matches;
    }
  return matches;
}
export function checkLot(l: Lot) {
  const buckets = [
    l.availableQty,
    l.reservedQty,
    l.inTransitQty,
    l.deliveredQty,
    l.writtenOffQty,
  ];
  if (
    !buckets.every((q) => Number.isSafeInteger(q) && q >= 0) ||
    buckets.reduce((a, b) => a + b, 0) !== l.receivedQty
  )
    throw new Error("Lot imbalance");
}
export function checkBalance(n: Need) {
  if (
    ![n.reservedQty, n.inTransitQty, n.fulfilledQty, n.targetQty].every(
      (q) => Number.isSafeInteger(q) && q >= 0,
    ) ||
    n.reservedQty + n.inTransitQty + n.fulfilledQty + n.openBalance !==
      n.targetQty
  )
    throw new Error("Demand imbalance");
}
