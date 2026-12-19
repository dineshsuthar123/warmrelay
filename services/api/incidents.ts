import { incidentSchema, type Incident } from "../../packages/contracts/index";
import {
  eventsAt,
  Transaction,
  type Assignment,
  type AuditRow,
  type IncidentRow,
  type Member,
} from "./store";

export function confirmationTime(m: Assignment) {
  if (m.state === "DELIVERED") return m.receiptConfirmedAt;
  if (m.state === "RETURNED") return m.returnConfirmedAt;
}

// Both the read projection and disposition command verify the immutable event
// against the terminal mission. A volunteer report is never a confirmation.
export function confirmation(
  m: Assignment,
  e?: AuditRow,
): Incident["evidence"] {
  const at = confirmationTime(m);
  if (
    !at ||
    !e ||
    e.at !== at ||
    e.state !== m.state ||
    (m.confirmationEventId !== undefined && m.confirmationEventId !== e.id) ||
    e.missionId !== m.id ||
    e.lotId !== m.lotId ||
    e.needId !== m.currentNeedId ||
    !e.version ||
    !Number.isSafeInteger(e.version) ||
    e.version < 1 ||
    e.version > m.version ||
    e.quantity !== m.quantity ||
    !e.actorSubject ||
    e.actorSubject === m.volunteerSubject ||
    e.actor !== m.confirmedBy
  )
    return;
  const command = m.state === "DELIVERED" ? "receipts" : "returns";
  if (e.command !== command) return;
  return { id: e.id, at, actor: e.actor, command, quantity: e.quantity };
}

export function uniqueConfirmation(m: Assignment, events: AuditRow[]) {
  const matches = events.map((e) => confirmation(m, e)).filter(Boolean);
  return matches.length === 1 ? matches[0] : undefined;
}

// Load only the referenced events, even when the 500 newest events contain
// none of them. Group duplicate statements about one assignment. For legacy
// assignments, query the exact server timestamp with bounded concurrency.
async function evidenceFor(missions: Assignment[]) {
  const confirmations = new Map<string, Incident["evidence"]>();
  const anchored = missions.filter(
    (m) => confirmationTime(m) && m.confirmationEventId,
  );
  for (let offset = 0; offset < anchored.length; offset += 75) {
    const batch = anchored.slice(offset, offset + 75);
    const tx = new Transaction();
    const refs = batch.map(
      (m) => confirmationTime(m) + "#" + m.confirmationEventId,
    );
    await tx.load(...refs.map((ref) => "EVENT#" + ref));
    batch.forEach((m, index) => {
      const ref = refs[index];
      if (tx.get("EVENT", ref)) {
        const event = tx.must("EVENT", ref);
        if (event.id === m.confirmationEventId)
          confirmations.set(m.id, confirmation(m, event));
      }
    });
  }
  const legacy = missions.filter(
    (m) => confirmationTime(m) && !m.confirmationEventId,
  );
  const times = [...new Set(legacy.map((m) => confirmationTime(m)!))];
  for (let offset = 0; offset < times.length; offset += 5) {
    await Promise.all(
      times.slice(offset, offset + 5).map(async (at) => {
        const events = await eventsAt(at);
        for (const m of legacy.filter((m) => confirmationTime(m) === at)) {
          confirmations.set(m.id, uniqueConfirmation(m, events));
        }
      }),
    );
  }
  return confirmations;
}

export async function incidentViews(
  records: IncidentRow[],
  missions: Map<string, Assignment>,
  member?: Member,
): Promise<Incident[]> {
  if (member?.role !== "coordinator" || member.siteIds.length) return [];
  const related = [...new Set(records.map((i) => missions.get(i.missionId)!))];
  const confirmations = await evidenceFor(related);
  return records
    .map((i) => {
      const m = missions.get(i.missionId)!;
      return incidentSchema.parse({
        id: i.id,
        missionId: i.missionId,
        version: i.version,
        at: i.at,
        actor: i.actor,
        reason: i.reason,
        status: i.status,
        command: i.command,
        quantity: i.quantity,
        actualQty: i.actualQty,
        reportedNeedId: i.reportedNeedId ?? i.needId,
        reportedAt: i.reportedAt,
        currentNeedId: m.currentNeedId,
        canReview: member.subject !== m.volunteerSubject,
        evidence: confirmations.get(i.missionId),
        review: i.review,
      });
    })
    .sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id));
}
