import {
  type Command,
  type Input,
  type Result,
  type Activity,
} from "../../packages/contracts/index";
import {
  requireThat as ensure,
  row,
  asISO,
  lot,
  need,
  open,
  canSend,
  checkNeed,
  compatible,
  checkWindow,
  checkBalance,
  checkLot,
  deadline,
  active,
  collected,
} from "../../packages/domain/index";
import type { Transaction, Member, Assignment } from "./store";
import {
  confirmation,
  confirmationTime,
  uniqueConfirmation,
} from "./incidents";
import { eventsAt } from "./store";

type Action =
  | { [K in Command]: { name: K; input: Input<K> } }[Command]
  | { name: "expire"; input: {} };
export type Intent = Action & { target: string };
export type Operator =
  Member | { role: "worker"; subject: string; name: string; siteIds: string[] };
export type Change = {
  result: Result;
  event: Activity & Record<string, unknown>;
  siteId?: string;
};

function authorize(ok: unknown, receipt = false): asserts ok {
  ensure(
    ok,
    receipt ? "RECEIPT_REQUIRES_AUTHORIZED_SITE" : "FORBIDDEN",
    receipt
      ? "Only staff at this destination or an authorized coordinator can confirm receipt."
      : "Your account cannot make this change.",
    403,
  );
}
export function siteAccess(actor: Operator, siteId: string) {
  return (
    (actor.role === "coordinator" && actor.siteIds.length === 0) ||
    actor.siteIds.includes(siteId)
  );
}
function sameVersion(x: { version: number }, version: number) {
  ensure(
    x.version === version,
    "MISSION_STATE_CONFLICT",
    "This record has changed. Review the latest details before continuing.",
  );
}
function reviewed(n: {
  targetQty: number;
  requirementsRevision: number;
  end: string;
}) {
  return {
    acknowledgedRequirementsRevision: n.requirementsRevision,
    reviewedTargetQty: n.targetQty,
    reviewedEnd: n.end,
  };
}

export async function apply(
  tx: Transaction,
  actor: Operator,
  intent: Intent,
  uid: string,
  t: number,
): Promise<Change> {
  const { target, name, input } = intent;
  const now = asISO(t);
  const coordinator = actor.role === "coordinator";
  const receiver = actor.role === "receiving";
  const volunteer = actor.role === "volunteer";
  const event = {
    id: uid,
    at: now,
    actor: actor.name,
    actorSubject: actor.subject,
    command: name,
    ...("reason" in input ? { reason: input.reason } : {}),
  };
  function record(
    id: string,
    message: string,
    fields: Record<string, unknown>,
    outcome = "SAVED",
    siteId?: string,
  ): Change {
    return {
      result: { id, command: name, outcome },
      event: { ...event, message, siteId, ...fields },
      siteId,
    };
  }
  if (name === "locations") {
    authorize(coordinator);
    checkWindow(input);
    tx.put("LOCATION", uid, { ...row(uid, now), ...input });
    return record(
      uid,
      "added a " +
        (input.kind === "COLLECTION" ? "collection point" : "receiving site"),
      { locationId: uid, version: 1 },
    );
  }
  if (name === "lots") {
    authorize(coordinator);
    await tx.load("LOCATION#" + input.collectionPointId);
    const loc = tx.must("LOCATION", input.collectionPointId);
    authorize(loc.kind === "COLLECTION" && siteAccess(actor, loc.id));
    checkWindow(input);
    const l = lot(uid, now, input);
    tx.put("LOT", uid, l);
    return record(
      uid,
      "recorded " + l.receivedQty + " inspected blankets at " + loc.name,
      { lotId: uid, quantity: l.receivedQty, version: 1 },
      "SAVED",
      loc.id,
    );
  }
  if (name === "adjustments") {
    authorize(coordinator);
    await tx.load("LOT#" + target);
    const l = tx.must("LOT", target);
    authorize(siteAccess(actor, l.collectionPointId));
    sameVersion(l, input.version);
    ensure(
      l.availableQty >= input.writeOffQty,
      "INSUFFICIENT_STOCK",
      "Only available blankets can be written off.",
    );
    l.availableQty -= input.writeOffQty;
    l.writtenOffQty += input.writeOffQty;
    checkLot(l);
    tx.put("LOT", target, l);
    return record(
      target,
      "wrote off " + input.writeOffQty + " available blankets",
      { lotId: target, quantity: input.writeOffQty, version: l.version + 1 },
      "SAVED",
      l.collectionPointId,
    );
  }
  if (name === "needs" || name === "amend") {
    authorize(coordinator || receiver);
    if (name === "amend") await tx.load("NEED#" + target);
    const site =
      name === "needs"
        ? input.receivingSiteId
        : tx.must("NEED", target).receivingSiteId;
    authorize(siteAccess(actor, site));
    await tx.load("LOCATION#" + site);
    const loc = tx.must("LOCATION", site);
    authorize(loc.kind === "RECEIVING");
    checkWindow(input);
    if (name === "needs") {
      tx.put("NEED", uid, need(uid, now, input));
      return record(
        uid,
        "recorded a request for " +
          input.targetQty +
          " blankets at " +
          loc.name,
        { needId: uid, targetQty: input.targetQty, version: 1 },
        "SAVED",
        site,
      );
    }
    const n = tx.must("NEED", target);
    ensure(
      n.version === input.version,
      "NEED_REQUIRES_REVIEW",
      "This request changed. Check the latest quantities before editing.",
    );
    const { reason, version, ...fields } = input;
    const old = n.targetQty;
    if (
      n.targetQty !== fields.targetQty ||
      n.status !== fields.status ||
      n.start !== fields.start ||
      n.end !== fields.end ||
      n.validUntil !== fields.validUntil ||
      n.instructions !== fields.instructions
    )
      n.requirementsRevision++;
    n.openBalance += fields.targetQty - old;
    Object.assign(n, fields, { confirmedAt: now });
    checkBalance(n);
    tx.put("NEED", target, n);
    return record(
      target,
      "updated " +
        loc.name +
        " from " +
        old +
        " to " +
        n.targetQty +
        " blankets (" +
        n.status.toLowerCase() +
        ")",
      {
        needId: target,
        oldTarget: old,
        targetQty: n.targetQty,
        version: n.version + 1,
        requirementsRevision: n.requirementsRevision,
      },
      "SAVED",
      site,
    );
  }
  if (name === "reserve") {
    authorize(volunteer);
    ensure(
      !actor.activeMissionId,
      "ACTIVE_MISSION_EXISTS",
      "Finish your current mission before claiming another.",
    );
    const q = input.quantity;
    ensure(
      q <= (actor.capacity ?? 10000),
      "CAPACITY_EXCEEDED",
      "Choose a quantity within your carrying limit.",
      422,
    );
    const l = tx.must("LOT", input.lotId);
    const n = tx.must("NEED", input.needId);
    await tx.load(
      "LOCATION#" + l.collectionPointId,
      "LOCATION#" + n.receivingSiteId,
    );
    const origin = tx.must("LOCATION", l.collectionPointId);
    const destination = tx.must("LOCATION", n.receivingSiteId);
    ensure(
      l.availableQty >= q,
      "INSUFFICIENT_STOCK",
      "These blankets were just reserved. " +
        l.availableQty +
        " remain at " +
        origin.name +
        ".",
    );
    ensure(
      canSend(t, l, origin),
      "COLLECTION_CLOSED",
      "The collection window is closed.",
    );
    ensure(
      compatible(l, n),
      "INCOMPATIBLE_STOCK",
      "This item does not match the request.",
    );
    checkNeed(t, n, destination, input.requirementsRevision, q);
    l.availableQty -= q;
    l.reservedQty += q;
    n.openBalance -= q;
    n.reservedQty += q;
    actor.activeMissionId = uid;
    const mission: Assignment = {
      ...row(uid, now),
      lotId: l.id,
      currentNeedId: n.id,
      volunteerSubject: actor.subject,
      volunteerName: actor.name,
      quantity: q,
      skuId: l.skuId,
      state: "RESERVED",
      ...reviewed(n),
      reservationExpiresAt: deadline(t, [l.end, origin.end]),
    };
    checkBalance(n);
    checkLot(l);
    tx.put("MISSION", uid, mission);
    tx.put("MEMBER", actor.subject, actor);
    tx.put("LOT", l.id, l);
    tx.put("NEED", n.id, n);
    return record(
      uid,
      "reserved " + q + " blankets for " + destination.name,
      {
        missionId: uid,
        lotId: l.id,
        needId: n.id,
        quantity: q,
        state: mission.state,
        version: 1,
      },
      mission.state,
    );
  }

  if (name === "dispositions") {
    authorize(coordinator && actor.siteIds.length === 0);
    const statement = tx.must("INCIDENT", target);
    await tx.load("MISSION#" + statement.missionId);
    const mission = tx.must("MISSION", statement.missionId);
    authorize(actor.subject !== mission.volunteerSubject);
    ensure(
      statement.id === target &&
        statement.missionId === mission.id &&
        statement.version === input.version &&
        mission.version === input.missionVersion &&
        statement.status === "OPEN",
      "INCIDENT_CHANGED",
      "This incident or mission has changed. Review the latest details before continuing.",
    );
    const at = confirmationTime(mission);
    const required =
      "Review requires the recorded full receipt or full return for this mission. Keep the incident open until the full count can be verified.";
    ensure(
      at &&
        statement.quantity === mission.quantity &&
        statement.lotId === mission.lotId,
      "CONFIRMATION_REQUIRED",
      required,
    );
    // Legacy missions lack an immutable event pointer. The same unique
    // match required by the read path must exist before the guarded read.
    if (!mission.confirmationEventId)
      ensure(
        uniqueConfirmation(mission, await eventsAt(at))?.id ===
          input.evidenceId,
        "CONFIRMATION_REQUIRED",
        required,
      );
    const ref = at + "#" + input.evidenceId;
    await tx.load("EVENT#" + ref);
    const evidence =
      tx.get("EVENT", ref) && confirmation(mission, tx.must("EVENT", ref));
    ensure(
      evidence?.id === input.evidenceId,
      "CONFIRMATION_REQUIRED",
      required,
    );
    statement.review = {
      reason: input.reason,
      actor: actor.name,
      at: now,
      evidenceId: evidence.id,
    };
    statement.status = "RESOLVED";
    tx.put("INCIDENT", target, statement);
    return record(
      target,
      "reviewed a discrepancy against the recorded full " +
        (evidence.command === "receipts" ? "receipt" : "return"),
      {
        incidentId: target,
        missionId: mission.id,
        lotId: mission.lotId,
        needId: mission.currentNeedId,
        quantity: mission.quantity,
        version: statement.version + 1,
        missionVersion: mission.version,
        evidenceId: evidence.id,
        status: statement.status,
      },
      statement.status,
    );
  }

  const m = tx.must("MISSION", target);
  // A stale sweep candidate is harmless. Missing data or a broken slot for a
  // still-due mission is a separate operational failure and must surface.
  if (name === "expire")
    ensure(
      m.state === "RESERVED" && Date.parse(m.reservationExpiresAt) <= t,
      "STALE_EXPIRY",
      "This reservation is no longer due for expiry.",
    );
  const own = actor.subject === m.volunteerSubject;
  const from = m.state;
  const q = m.quantity;
  if (name === "receipts" || name === "returns")
    authorize(
      !own && (coordinator || (name === "receipts" && receiver)),
      name === "receipts",
    );
  if (volunteer) authorize(own);
  await tx.load(
    "LOT#" + m.lotId,
    "NEED#" + m.currentNeedId,
    "MEMBER#" + m.volunteerSubject,
  );
  const l = tx.must("LOT", m.lotId),
    n = tx.must("NEED", m.currentNeedId);
  const assignee = tx.must("MEMBER", m.volunteerSubject);
  if (receiver)
    authorize(siteAccess(actor, n.receivingSiteId), name === "receipts");
  if (active(m))
    ensure(
      assignee.activeMissionId === m.id,
      "MISSION_STATE_CONFLICT",
      "The assignment needs coordinator review.",
    );
  const details = {
    missionId: target,
    lotId: l.id,
    quantity: q,
    from,
    originalNeedId: n.id,
  };
  function save(
    message: string,
    siteId?: string,
    outcome: string = m.state,
    more: Record<string, unknown> = {},
  ) {
    tx.put("MISSION", m.id, m);
    return record(
      m.id,
      message,
      {
        ...details,
        needId: m.currentNeedId,
        state: m.state,
        version: m.version + 1,
        ...more,
      },
      outcome,
      siteId,
    );
  }
  function move() {
    checkBalance(n);
    checkLot(l);
    tx.put("LOT", l.id, l);
    tx.put("NEED", n.id, n);
  }
  function release() {
    ensure(
      assignee.activeMissionId === m.id,
      "MISSION_STATE_CONFLICT",
      "The active mission has changed.",
    );
    delete assignee.activeMissionId;
    tx.put("MEMBER", assignee.subject, assignee);
  }
  function allowed(ok: boolean) {
    ensure(
      ok,
      "MISSION_STATE_CONFLICT",
      "This step is unavailable. Refresh to see the current mission.",
    );
  }
  function incident(reason: string, facts: Record<string, unknown>) {
    const count =
      typeof facts.actualQty === "number"
        ? facts.actualQty + " of " + q
        : undefined;
    m.attentionReason = count
      ? "Reported " + count + " blankets. " + reason
      : reason;
    tx.put("INCIDENT", uid, {
      ...event,
      ...details,
      reason,
      ...facts,
      command: name === "delivery-reports" ? "delivery-reports" : "incidents",
      missionVersion: m.version + 1,
      needId: m.currentNeedId,
      status: "OPEN",
      version: 1,
    });
    return save(
      count
        ? "reported " + count + " blankets"
        : "reported a problem with " + q + " blankets",
      receiver ? n.receivingSiteId : undefined,
      "INCIDENT",
      { ...facts, reason, incidentId: uid },
    );
  }

  if (name === "delivery-reports") {
    authorize(own && volunteer);
    ensure(
      input.version <= m.version,
      "MISSION_STATE_CONFLICT",
      "Refresh this mission before reporting.",
    );
    const facts = {
      reportedAt: input.reportedAt,
      reportedNeedId: input.needId,
      reportVersion: input.version,
    };
    if (input.needId !== m.currentNeedId) {
      ensure(
        m.previousNeedIds?.includes(input.needId),
        "DESTINATION_CHANGED",
        "This destination was never assigned to your mission. Contact the coordinator.",
      );
      return incident("The report names a different destination.", facts);
    }
    if (m.state === "DELIVERED" || m.state === "DELIVERY_REPORTED") {
      return record(
        target,
        "added delivery evidence for " + q + " blankets",
        { ...details, ...facts, version: m.version, state: m.state },
        m.state,
      );
    }
    if (m.state !== "IN_TRANSIT")
      return incident(
        "This delivery report conflicts with the recorded custody.",
        facts,
      );
    // Version 1 is always the reservation. For new pickups, also distinguish
    // later reservation revisions from harmless post-collection edits.
    if (input.version < (m.pickupVersion ?? 2))
      return incident(
        "The report refers to a version before collection was confirmed.",
        facts,
      );
    m.state = "DELIVERY_REPORTED";
    m.deliveryReportedAt = now;
    delete m.proposal;
    return save(
      "reported delivery of " + q + " blankets",
      undefined,
      m.state,
      facts,
    );
  }
  if (name !== "expire") {
    if (
      m.state === "EXPIRED" &&
      (name === "pickup" || name === "review-need" || name === "cancel")
    )
      ensure(
        false,
        "RESERVATION_EXPIRED",
        "Your collection deadline passed. Check available pickups and claim again.",
      );
    sameVersion(m, input.version);
  }
  if (name === "incidents") {
    authorize(receiver || coordinator || (own && volunteer));
    return incident(input.reason, { actualQty: input.actualQty });
  }
  if (
    name === "expire" ||
    name === "cancel" ||
    name === "pickup" ||
    name === "review-need"
  ) {
    authorize(
      name === "expire"
        ? actor.role === "worker"
        : (own && volunteer) || (coordinator && name === "cancel"),
    );
    allowed(m.state === "RESERVED");
    const expired = Date.parse(m.reservationExpiresAt) <= t;
    if (name !== "expire")
      ensure(
        !expired,
        "RESERVATION_EXPIRED",
        "The collection deadline passed. Check available pickups and claim again.",
      );
    if (name === "cancel" || name === "expire") {
      l.reservedQty -= q;
      l.availableQty += q;
      n.reservedQty -= q;
      n.openBalance += q;
      m.state = name === "cancel" ? "CANCELLED" : "EXPIRED";
      release();
      move();
      return save(
        (name === "cancel" ? "cancelled" : "released") +
          " a reservation for " +
          q +
          " blankets",
      );
    }
    await tx.load(
      "LOCATION#" + l.collectionPointId,
      "LOCATION#" + n.receivingSiteId,
    );
    ensure(
      canSend(t, l, tx.must("LOCATION", l.collectionPointId)),
      "COLLECTION_CLOSED",
      "The collection point is closed.",
    );
    checkNeed(
      t,
      n,
      tx.must("LOCATION", n.receivingSiteId),
      input.requirementsRevision,
      0,
    );
    if (name === "review-need") {
      Object.assign(m, reviewed(n));
      return save("reviewed the updated request for " + q + " blankets");
    }
    ensure(
      m.acknowledgedRequirementsRevision === n.requirementsRevision,
      "NEED_REQUIRES_REVIEW",
      "Review the changed request before collecting.",
    );
    l.reservedQty -= q;
    l.inTransitQty += q;
    n.reservedQty -= q;
    n.inTransitQty += q;
    m.state = "IN_TRANSIT";
    m.pickupConfirmedAt = now;
    m.pickupVersion = m.version + 1;
    move();
    return save("confirmed collection of " + q + " blankets");
  }
  if (name === "receipts" || name === "returns") {
    allowed(collected(m));
    const receipt = name === "receipts";
    const site = receipt ? n.receivingSiteId : l.collectionPointId;
    authorize(siteAccess(actor, site), receipt);
    if (coordinator)
      ensure(
        !!input.reason,
        "REASON_REQUIRED",
        "Record why you are confirming on behalf of this site.",
        422,
      );
    l.inTransitQty -= q;
    n.inTransitQty -= q;
    if (receipt) {
      l.deliveredQty += q;
      n.fulfilledQty += q;
      m.receiptConfirmedAt = now;
      m.state = "DELIVERED";
    } else {
      l.availableQty += q;
      n.openBalance += q;
      m.returnConfirmedAt = now;
      m.state = "RETURNED";
    }
    m.confirmedBy = actor.name;
    m.confirmationEventId = uid;
    delete m.proposal;
    delete m.attentionReason;
    release();
    move();
    return save(
      (receipt ? "confirmed receipt of " : "confirmed the full return of ") +
        q +
        " blankets",
      site,
    );
  }
  const proposing = name === "reroute-proposals";
  authorize(proposing ? coordinator : volunteer && own);
  allowed(m.state === "IN_TRANSIT");
  const proposal = m.proposal;
  if (!proposing)
    ensure(
      proposal &&
        proposal.id === input.proposalId &&
        proposal.originalNeedId === m.currentNeedId &&
        Date.parse(proposal.expiresAt) > t,
      "DESTINATION_CHANGED",
      "This proposal expired or changed. Keep your original destination until you accept an updated proposal.",
    );
  const alternate = proposing ? input.needId : proposal!.needId;
  ensure(
    alternate !== n.id,
    "DESTINATION_CHANGED",
    "Choose a different destination.",
  );
  await tx.load("NEED#" + alternate);
  const next = tx.must("NEED", alternate);
  ensure(
    compatible(l, next) && next.receivingSiteId !== n.receivingSiteId,
    "DESTINATION_CHANGED",
    "Choose another compatible receiving site.",
  );
  await tx.load("LOCATION#" + next.receivingSiteId);
  const destination = tx.must("LOCATION", next.receivingSiteId);
  checkNeed(
    t,
    next,
    destination,
    proposing ? input.requirementsRevision : proposal!.requirementsRevision,
    q,
  );
  if (proposing) {
    m.proposal = {
      id: uid,
      originalNeedId: n.id,
      needId: next.id,
      requirementsRevision: next.requirementsRevision,
      expiresAt: deadline(t, [next.end, next.validUntil, destination.end]),
      proposedAt: now,
      reason: input.reason,
      quantity: q,
      proposedBy: actor.name,
    };
    return save(
      "proposed " + destination.name + " for " + q + " blankets",
      undefined,
      m.state,
      { proposalId: uid, proposedNeedId: next.id },
    );
  }
  n.inTransitQty -= q;
  n.openBalance += q;
  next.openBalance -= q;
  next.inTransitQty += q;
  checkBalance(n);
  checkBalance(next);
  tx.put("NEED", n.id, n);
  tx.put("NEED", next.id, next);
  m.previousNeedIds = [
    ...new Set([...(m.previousNeedIds ?? []), m.currentNeedId]),
  ];
  m.currentNeedId = next.id;
  Object.assign(m, reviewed(next));
  delete m.proposal;
  return save(
    "accepted " + destination.name + " for " + q + " blankets",
    undefined,
    m.state,
    { proposalId: input.proposalId },
  );
}
