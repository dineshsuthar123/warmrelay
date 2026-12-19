import type {
  Board,
  Need,
  Lot,
  Mission,
  Location,
} from "../../packages/contracts";
import {
  active,
  canReceive,
  canSend,
  compatible,
  open,
} from "../../packages/domain";
export { active };
export function coverage(
  n: Pick<
    Need,
    | "reservedQty"
    | "inTransitQty"
    | "fulfilledQty"
    | "targetQty"
    | "openBalance"
  >,
) {
  const commitment = n.reservedQty + n.inTransitQty;
  const totalExcess = Math.max(0, -n.openBalance);
  return {
    commitment,
    unassigned: Math.max(0, n.openBalance),
    totalExcess,
    historicalExcess: Math.max(0, n.fulfilledQty - n.targetQty),
    activeExcess: Math.min(commitment, totalExcess),
  };
}
export const short = (id: string) => id.slice(0, 7).toUpperCase();
export const stages = {
  RESERVED: "Reserved",
  IN_TRANSIT: "With volunteer",
  DELIVERY_REPORTED: "Awaiting receipt",
  DELIVERED: "Receipt confirmed",
  RETURNED: "Returned",
  CANCELLED: "Cancelled",
  EXPIRED: "Expired",
};
export function site(b: Board, id: string) {
  return b.locations.find((x) => x.id === id);
}
export function eligibility(now: string, n: Need, location?: Location) {
  const t = Date.parse(now);
  if (!location || location.kind !== "RECEIVING")
    return "Receiving site unavailable";
  if (canReceive(t, n, location)) return "";
  if (n.status !== "OPEN") return n.status === "PAUSED" ? "Paused" : "Closed";
  if (!open(t, location)) return "Site outside operating hours";
  if (!open(t, n))
    return now < n.start
      ? "Receiving window not open"
      : "Receiving window closed";
  return now >= n.validUntil
    ? "Confirmation expired"
    : "Confirmation not yet valid";
}
export function alternate(b: Board, l: Lot, n: Need, current: Need, q: number) {
  if (n.receivingSiteId === current.receivingSiteId)
    return "Already assigned here";
  if (!compatible(l, n)) return "Different item or unit";
  return (
    eligibility(b.now, n, site(b, n.receivingSiteId)) ||
    (n.openBalance < q
      ? "Can receive " + Math.max(0, n.openBalance) + " of " + q + " blankets"
      : "")
  );
}
export function totals(b: Board) {
  const drive = b.session.role === "public" || b.session.role === "coordinator";
  const sum = (k: "availableQty" | "reservedQty" | "deliveredQty") =>
    drive ? b.lots.reduce((a, x) => a + x[k], 0) : undefined;
  const byState = (s: Mission["state"]) =>
    b.missions.filter((m) => m.state === s).reduce((a, m) => a + m.quantity, 0);
  const ready = drive
    ? b.lots.reduce((a, l) => {
        const loc = site(b, l.collectionPointId);
        return (
          a + (loc && canSend(Date.parse(b.now), l, loc) ? l.availableQty : 0)
        );
      }, 0)
    : undefined;
  return {
    available: sum("availableQty"),
    ready,
    reserved: sum("reservedQty") ?? byState("RESERVED"),
    moving: byState("IN_TRANSIT"),
    reported: byState("DELIVERY_REPORTED"),
    received: sum("deliveredQty") ?? byState("DELIVERED"),
    requested: b.needs.reduce((a, n) => a + n.targetQty, 0),
    unassigned: b.needs.reduce((a, n) => a + coverage(n).unassigned, 0),
  };
}
export type Task = {
  id: string;
  l: Lot;
  n: Need;
  from: Location;
  to: Location;
  q: number;
  m?: Mission;
};
export function tasks(b: Board): Task[] {
  const lots = new Map(b.lots.map((l) => [l.id, l])),
    needs = new Map(b.needs.map((n) => [n.id, n])),
    places = new Map(b.locations.map((x) => [x.id, x]));
  const result: Task[] = [];
  function add(lotId: string, needId: string, q: number, m?: Mission) {
    const l = lots.get(lotId),
      n = needs.get(needId);
    if (!l || !n) return;
    const from = places.get(l.collectionPointId),
      to = places.get(n.receivingSiteId);
    if (from && to)
      result.push({ id: m?.id ?? lotId + "/" + needId, l, n, from, to, q, m });
  }
  for (const m of b.missions) add(m.lotId, m.currentNeedId, m.quantity, m);
  for (const s of b.suggestions) add(s.lotId, s.needId, s.quantity);
  return result;
}
export const stale = ({ m, n }: Task) =>
  !!m &&
  active(m) &&
  m.acknowledgedRequirementsRevision !== n.requirementsRevision;
export function proposalStatus(b: Board, t: Task) {
  const proposal = t.m?.proposal;
  if (!proposal) return;
  const target = b.needs.find((n) => n.id === proposal.needId);
  const problem =
    proposal.expiresAt <= b.now
      ? "Proposal expired"
      : !target
        ? "Proposed site unavailable"
        : proposal.originalNeedId !== t.n.id ||
            proposal.requirementsRevision !== target.requirementsRevision
          ? "The request changed after this proposal"
          : alternate(b, t.l, target, t.n, t.q);
  return { target, problem };
}
export const contains = (term: string, ...values: (string | undefined)[]) =>
  values.join(" ").toLowerCase().includes(term.trim().toLowerCase());
export const matches = (term: string, t: Task) =>
  contains(
    term,
    t.from.name,
    t.to.name,
    t.l.id,
    t.m?.volunteerName,
    t.id,
    t.m && stages[t.m.state],
  );
export type Decision = {
  id: string;
  rank: number;
  title: string;
  description: string;
  action: string;
  route: string;
  actor: string;
  qty: number;
  reasons: string[];
};
export function decisions(b: Board, all: Task[]) {
  const list: Decision[] = [];
  for (const t of all) {
    const { m, to, q, n } = t;
    if (!m) continue;
    const incidents = (b.incidents || []).filter(
      (x) => x.missionId === m.id && x.status === "OPEN",
    );
    const blocked = eligibility(b.now, n, to);
    const changed = stale(t) || blocked;
    const expired = m.reservationExpiresAt <= b.now;
    const route = "mission/" + m.id;
    const reasons: string[] = [];
    if (active(m) && changed) reasons.push(blocked || "Request changed");
    const proposal = proposalStatus(b, t);
    if (active(m) && proposal)
      reasons.push(proposal.problem || "Proposal outstanding");
    if (m.state === "DELIVERY_REPORTED") reasons.push("Receipt pending");
    const add = (
      rank: number,
      title: string,
      description: string,
      action: string,
      actor: string,
      path = route,
    ) =>
      list.push({
        id: m.id,
        rank,
        title,
        description,
        action,
        actor,
        route: path,
        qty: q,
        reasons,
      });
    const detail = q + " blankets · " + m.volunteerName + " · " + to.name;
    if (incidents.length || m.attentionReason) {
      add(
        0,
        incidents.length > 1
          ? incidents.length + " open incidents"
          : "Evidence needs review",
        detail + " · " + stages[m.state],
        incidents.length ? "Review incident" : "Review handoff",
        "Coordinator",
        incidents.length ? "incident/" + incidents[0].id : route,
      );
    } else if (m.state === "IN_TRANSIT" && (changed || m.proposal)) {
      const waiting = proposal && !proposal.problem;
      add(
        1,
        waiting
          ? "Destination awaiting acceptance"
          : changed
            ? "Destination needs review"
            : "Proposal needs review",
        detail,
        "Review destination",
        waiting ? m.volunteerName : "Coordinator",
      );
    } else if (m.state === "DELIVERY_REPORTED")
      add(2, "Delivery reported", detail, "Review report", to.name);
    else if (
      m.state === "RESERVED" &&
      (changed ||
        Date.parse(m.reservationExpiresAt) - Date.parse(b.now) <= 300000)
    )
      add(
        3,
        expired
          ? "Deadline passed"
          : changed
            ? "Request changed before pickup"
            : "Collection due soon",
        detail,
        "Review reservation",
        expired ? "Release worker" : m.volunteerName,
      );
  }
  return list.sort((a, c) => a.rank - c.rank || a.id.localeCompare(c.id));
}
export function sortedNeeds(b: Board) {
  return [...b.needs].sort(
    (a, c) =>
      a.urgency.localeCompare(c.urgency) ||
      a.end.localeCompare(c.end) ||
      a.confirmedAt.localeCompare(c.confirmedAt) ||
      a.id.localeCompare(c.id),
  );
}
