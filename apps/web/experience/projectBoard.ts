import type { Board } from "../../../packages/contracts";
import { site, stages, type Task } from "../presentation";
import type { SceneModel, Slot } from "./model";

export type Anchor = {
  slot: Slot;
  title: string;
  caption: string;
  label: string;
  path: string;
};
export type Focus = {
  task?: Task;
  place?: string;
  knot?: string;
  inspect?: number;
  branch?: "accepted" | "proposed";
  highlight?: Slot;
  finalStitch: number;
  pending: boolean;
  queued: boolean;
  uncertain: boolean;
  zoom?: boolean;
};
export function projectBoard(b: Board, focus: Focus) {
  const t = focus.task,
    m = t?.m;
  const coord = b.session.role === "coordinator",
    vol = b.session.role === "volunteer";
  const next =
    m?.proposal &&
    b.needs.find((n) => n.id === m.proposal?.needId)?.receivingSiteId;
  const anchors: Anchor[] = [];
  const positions = new Map<string, Slot>();
  // A fixed family of silhouettes avoids label piles. Pin relevant endpoints
  // before grouping any remaining places. The launcher indexes every record.
  for (const depot of [false, true]) {
    const places = b.locations
      .filter((l) => l.kind === (depot ? "COLLECTION" : "RECEIVING"))
      .sort((a, c) => a.id.localeCompare(c.id));
    const pinned = [
      focus.place,
      t?.from.id,
      t?.to.id,
      next,
      ...b.session.siteIds,
    ].filter(Boolean);
    const ids = places.map((l) => l.id);
    const limit = depot ? 2 : 3;
    const shown = ids.slice(0, limit);
    for (const id of ids.filter(
      (id) => pinned.includes(id) && !shown.includes(id),
    )) {
      const offset = shown.findLastIndex((v) => !pinned.includes(v));
      if (offset >= 0) shown[offset] = id;
    }
    shown.forEach((id, index) => {
      if (vol && !pinned.includes(id)) return;
      const place = site(b, id)!;
      const slot = (depot ? "Depot" + index : "Site" + index) as Slot;
      positions.set(id, slot);
      const needs = b.needs.filter((n) => n.receivingSiteId === id);
      const available = b.lots
        .filter((l) => l.collectionPointId === id)
        .reduce((s, l) => s + l.availableQty, 0);
      const caption = depot
        ? available + " available"
        : needs.reduce((s, n) => s + n.targetQty, 0) + " requested";
      const path = vol
        ? m
          ? "mission/" + m.id
          : "match"
        : !depot && needs.length === 1
          ? "need/" + needs[0].id
          : b.session.role === "receiving"
            ? "needs"
            : "location/" + id;
      anchors.push({
        slot,
        title: place.name.replace(/ Collection Point$/, ""),
        caption,
        label: place.name + " · " + caption,
        path,
      });
    });
  }
  const accepted = t && positions.get(t.to.id),
    proposed = next ? positions.get(next) : undefined,
    from = t && positions.get(t.from.id);
  if (t) {
    const caption = focus.queued
      ? "Saved on device"
      : m
        ? stages[m.state]
        : "Possible match";
    anchors.push({
      slot: "Bundle",
      title: t.q + " blankets",
      label: t.q + " blankets · " + caption,
      caption,
      path: m ? "mission/" + m.id : "match",
    });
  }
  const knot =
    coord &&
    b.incidents?.find(
      (i) =>
        i.status === "OPEN" &&
        (focus.knot ? i.id === focus.knot : i.missionId === m?.id),
    );
  if (knot)
    anchors.push({
      slot: "Knot",
      title: "Review",
      caption: "Incident",
      label: "Review incident evidence",
      path: "incident/" + knot.id,
    });
  const scene: SceneModel = {
    slots: anchors.map((a) => a.slot),
    from,
    accepted,
    proposed,
    highlight:
      focus.highlight ??
      (focus.branch === "proposed"
        ? proposed
        : focus.branch === "accepted"
          ? accepted
          : undefined),
    focus:
      knot && focus.knot
        ? "Knot"
        : focus.place
          ? positions.get(focus.place)
          : focus.zoom && t
            ? "Bundle"
            : undefined,
    state: m?.state ?? (t ? "suggestion" : "idle"),
    inspect: focus.inspect,
    pending: focus.pending,
    queued: focus.queued,
    uncertain: focus.uncertain,
    finalStitch: focus.finalStitch,
  };
  return {
    anchors,
    scene,
    grouped: b.locations.length > positions.size && !vol,
  };
}

// Hydrate quietly. Only a transition observed within this identity boundary
// can close the stitch. A clipped history, stale retry or reload cannot earn it.
export function receiptEdge(previous: Board, current: Board) {
  if (
    previous.session.subject !== current.session.subject ||
    previous.session.organizationId !== current.session.organizationId ||
    previous.session.role !== current.session.role
  )
    return;
  const prior = new Map(previous.missions.map((m) => [m.id, m]));
  const observed = new Set(previous.activity.map((a) => a.id));
  return current.activity.find((a) => {
    if (a.command !== "receipts" || !a.missionId || observed.has(a.id))
      return false;
    const before = prior.get(a.missionId),
      after = current.missions.find((m) => m.id === a.missionId);
    return (
      !!before &&
      ["IN_TRANSIT", "DELIVERY_REPORTED"].includes(before.state) &&
      after?.state === "DELIVERED" &&
      after.receiptConfirmedAt === a.at
    );
  });
}
