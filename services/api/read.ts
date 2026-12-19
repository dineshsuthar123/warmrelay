import { z } from "zod";
import type {
  Board,
  Session,
  Lot,
  Need,
  Location,
} from "../../packages/contracts/index";
import {
  asISO,
  suggest,
  Problem,
  requireThat,
  collected,
  active,
  checkLot,
  checkBalance,
} from "../../packages/domain/index";
import { rows, org, type Member, type Assignment } from "./store";
import { incidentViews } from "./incidents";

// Strong prefix queries are individually current, not a transactional snapshot.
// Detect a read straddling a custody change before exposing contradictory totals.
export class ProjectionChanged extends Error {
  override name = "ProjectionChanged";
}
function reconcileView(
  lots: Lot[],
  needs: Need[],
  locations: Location[],
  missions: Assignment[],
  member?: Member,
) {
  const totals = new Map<
    string,
    { reserved: number; moving: number; delivered: number }
  >();
  const occupied = new Set<string>();
  for (const m of missions) {
    if (active(m)) {
      if (occupied.has(m.volunteerSubject)) throw new ProjectionChanged();
      occupied.add(m.volunteerSubject);
    }
    for (const key of ["LOT#" + m.lotId, "NEED#" + m.currentNeedId]) {
      const bucket = totals.get(key) ?? {
        reserved: 0,
        moving: 0,
        delivered: 0,
      };
      if (m.state === "RESERVED") bucket.reserved += m.quantity;
      if (collected(m)) bucket.moving += m.quantity;
      if (m.state === "DELIVERED") bucket.delivered += m.quantity;
      totals.set(key, bucket);
    }
  }
  const places = new Set(locations.map((x) => x.id));
  for (const x of [...lots, ...needs]) {
    const stock = "receivedQty" in x;
    if (stock) checkLot(x);
    else checkBalance(x);
    const key = (stock ? "LOT#" : "NEED#") + x.id;
    const expected = totals.get(key);
    if (
      !places.has(stock ? x.collectionPointId : x.receivingSiteId) ||
      (expected?.reserved ?? 0) !== x.reservedQty ||
      (expected?.moving ?? 0) !== x.inTransitQty ||
      (expected?.delivered ?? 0) !== (stock ? x.deliveredQty : x.fulfilledQty)
    )
      throw new ProjectionChanged();
    totals.delete(key);
  }
  if (
    totals.size ||
    (member &&
      missions.find((m) => active(m) && m.volunteerSubject === member.subject)
        ?.id !== member.activeMissionId)
  )
    throw new ProjectionChanged();
}

export function profile(member?: Member): Session {
  if (!member)
    return {
      role: "public",
      subject: "",
      siteIds: [],
      organizationId: "demo",
      name: "Sample drive",
    };
  const { subject, role, name, siteIds, activeMissionId, organizationId } =
    member;
  return { subject, role, name, siteIds, activeMissionId, organizationId };
}

async function board(t: number, member?: Member): Promise<Board> {
  const session = profile(member);
  const publicView = session.role === "public";
  const receiving = session.role === "receiving";
  const volunteer = session.role === "volunteer";
  const [locations, lots, needs, missions] = await Promise.all([
    rows("LOCATION"),
    rows("LOT"),
    rows("NEED"),
    rows("MISSION"),
  ]);
  reconcileView(lots, needs, locations, missions, member);
  const [statements, events] = await Promise.all([
    rows("INCIDENT"),
    rows("EVENT"),
  ]);
  const byMission = new Map(missions.map((m) => [m.id, m]));
  const open = new Map<string, number>();
  for (const i of statements) {
    const m = byMission.get(i.missionId);
    if (
      !m ||
      i.lotId !== m.lotId ||
      i.quantity !== m.quantity ||
      (i.missionVersion && i.missionVersion > m.version)
    )
      throw new ProjectionChanged();
    if (i.status === "OPEN") open.set(m.id, (open.get(m.id) ?? 0) + 1);
  }
  const byStatement = new Map(statements.map((i) => [i.id, i]));
  const versions = (records: { id: string; version: number }[]) =>
    new Map(records.map((record) => [record.id, record.version]));
  const needVersions = versions(needs),
    lotVersions = versions(lots),
    locationVersions = versions(locations);
  for (const e of events) {
    // An activity query can see a receipt committed after the totals were
    // read. A disposition's own version tracks the incident, not the mission.
    if (e.missionId) {
      const mission = byMission.get(e.missionId);
      const version =
        e.command === "dispositions" ? e.missionVersion : e.version;
      if (!mission || (version !== undefined && version > mission.version))
        throw new ProjectionChanged();
    } else {
      // A standalone event's version refers to its own entity. Never compare
      // mission event versions to the lot or request that they also mention.
      const loaded = e.needId
        ? needVersions.get(e.needId)
        : e.lotId
          ? lotVersions.get(e.lotId)
          : e.locationId
            ? locationVersions.get(e.locationId)
            : undefined;
      if (
        (e.needId || e.lotId || e.locationId) &&
        (loaded === undefined ||
          (e.version !== undefined && e.version > loaded))
      )
        throw new ProjectionChanged();
    }
    if (!e.incidentId) continue;
    const i = byStatement.get(e.incidentId);
    if (!i || (e.command === "dispositions" && i.status !== "RESOLVED"))
      throw new ProjectionChanged();
  }
  const incidents = await incidentViews(statements, byMission, member);
  const requests = needs.filter(
    (n) => !receiving || session.siteIds.includes(n.receivingSiteId),
  );
  const visible = missions.filter(
    (m) =>
      (!volunteer || m.volunteerSubject === session.subject) &&
      (!receiving || requests.some((n) => n.id === m.currentNeedId)),
  );
  const inventory = lots.filter(
    (l) => !receiving || visible.some((m) => m.lotId === l.id),
  );
  const points = locations.filter(
    (x) =>
      !receiving ||
      session.siteIds.includes(x.id) ||
      inventory.some((l) => l.collectionPointId === x.id),
  );
  const visibleEvents = events.filter((e) => {
    if (
      session.role !== "coordinator" &&
      (e.incidentId ||
        e.command === "incidents" ||
        e.command === "dispositions")
    )
      return false;
    if (!receiving && !volunteer) return true;
    if (
      receiving &&
      (e.command === "reroute-proposals" ||
        (e.needId && !requests.some((n) => n.id === e.needId)))
    )
      return false;
    if (e.missionId)
      return (
        visible.some((m) => m.id === e.missionId) &&
        (!receiving || !e.siteId || session.siteIds.includes(e.siteId))
      );
    return receiving && !!e.siteId && session.siteIds.includes(e.siteId);
  });
  // For the preview, expose counts and workflow only. Free text and member details
  // never enter the public response, including operator notes in historical events.
  return {
    session,
    now: asISO(t),
    locations: points.map((x) =>
      publicView
        ? { ...x, instructions: "", name: sampleName(x.id, x.kind) }
        : x,
    ),
    lots: inventory.map(({ notes, ...l }) =>
      session.role === "coordinator" ? { ...l, notes } : l,
    ),
    needs: requests.map((n) => (publicView ? { ...n, instructions: "" } : n)),
    incidents,
    missions: visible.map(
      ({
        volunteerSubject,
        previousNeedIds,
        pickupVersion,
        proposal,
        confirmationEventId,
        ...m
      }) => {
        // The legacy mission note can disappear at receipt or linger after a
        // disposition. Only the independent incident rows determine attention.
        const count = open.get(m.id) ?? 0;
        m.attentionReason = count
          ? session.role === "coordinator"
            ? count +
              (count === 1
                ? " incident needs review"
                : " incidents need review")
            : "Custody awaiting reconciliation"
          : undefined;
        return publicView
          ? {
              ...m,
              volunteerName: "Volunteer",
              confirmedBy: m.confirmedBy ? "Authorized staff" : undefined,
              proposal: proposal && {
                ...proposal,
                proposedBy: "Coordinator",
                reason: "Destination under review",
              },
            }
          : {
              ...m,
              ...(!receiving && proposal ? { proposal } : {}),
            };
      },
    ),
    activity: visibleEvents.map(
      ({ id, actor, at, command, message, missionId, reason }) => ({
        id,
        at,
        command,
        missionId,
        actor: publicView ? "Sample drive" : actor,
        message: publicView
          ? (publicMessages[command] ?? "updated the drive")
          : message,
        ...(session.role !== "coordinator" || !reason ? {} : { reason }),
      }),
    ),
    suggestions: receiving
      ? []
      : suggest(t, lots, needs, locations, member?.capacity),
  };
}
const publicMessages: Record<string, string> = {
  locations: "added a location",
  lots: "recorded inspected blankets",
  adjustments: "corrected available stock",
  needs: "recorded a request",
  amend: "updated a request",
  reserve: "reserved blankets",
  cancel: "cancelled a reservation",
  expire: "released an expired reservation",
  "review-need": "reviewed updated instructions",
  pickup: "confirmed collection",
  "delivery-reports": "added a delivery report",
  receipts: "confirmed receipt",
  returns: "confirmed a full return",
  "reroute-proposals": "proposed a new destination",
  "reroute-acceptances": "accepted a new destination",
  incidents: "flagged a discrepancy",
};
function sampleName(id: string, kind: string) {
  if (id === "north" || id === "west")
    return (id === "north" ? "North" : "West") + " Collection Point";
  if (["A", "B", "C"].includes(id)) return "Site " + id;
  return (
    (kind === "COLLECTION" ? "Collection point " : "Site ") + id.slice(0, 4)
  );
}
const filters = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.coerce.number().int().min(0).max(500).default(0),
  q: z.string().trim().max(64).optional(),
});
export async function project(
  route: string,
  t: number,
  query?: Record<string, string | undefined>,
  member?: Member,
) {
  if (route === "session") return profile(member);
  const match = /^missions\/([\w-]{1,80})$/.exec(route);
  const incident = /^incidents\/([\w-]{1,80})$/.exec(route);
  if (incident || route === "incidents")
    requireThat(
      member?.role === "coordinator" && member.siteIds.length === 0,
      "FORBIDDEN",
      "Only a drive coordinator can view incident details.",
      403,
    );
  const list = [
    "lots",
    "needs",
    "suggestions",
    "locations",
    "activity",
    "incidents",
  ].includes(route);
  if (
    !list &&
    !match &&
    !incident &&
    route !== "board" &&
    route !== "public/demo"
  )
    throw new Problem(404, "NOT_FOUND", "Record not found.");
  if (route === "public/demo" && org() !== "demo")
    throw new Problem(404, "NOT_FOUND", "Preview unavailable.");
  const options = filters.safeParse(query ?? {});
  requireThat(
    options.success && (list || !Object.keys(query ?? {}).length),
    "INVALID_FILTER",
    "Check the filters and page size.",
    400,
  );
  const data = await board(t, member);
  if (incident) {
    const result = data.incidents.find((i) => i.id === incident[1]);
    requireThat(result, "NOT_FOUND", "Incident not found.", 404);
    return result;
  }
  if (match) {
    const result = data.missions.find((m) => m.id === match[1]);
    requireThat(result, "NOT_FOUND", "Mission not found.", 404);
    return result;
  }
  if (!list) return { ...data, activity: data.activity.slice(0, 60) };
  const { limit, cursor, q } = options.data;
  const records =
    data[
      route as
        | "lots"
        | "needs"
        | "suggestions"
        | "locations"
        | "activity"
        | "incidents"
    ];
  const results = q
    ? records.filter((r) =>
        Object.values(r).some((value) =>
          String(value ?? "")
            .toLowerCase()
            .includes(q.toLowerCase()),
        ),
      )
    : records;
  return {
    items: results.slice(cursor, cursor + limit),
    nextCursor:
      results.length > cursor + limit ? String(cursor + limit) : undefined,
  };
}
