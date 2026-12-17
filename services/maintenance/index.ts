import { rows, type Options } from "../api/store";
import { expire, metrics } from "../api/index";

export async function sweep(options: Options = {}) {
  const now = (options.clock ?? Date.now)();
  // Follow every page so a full interactive board cannot strand reservations.
  const missions = await rows("MISSION", Infinity);
  const due = missions.filter(
    (m) => m.state === "RESERVED" && Date.parse(m.reservationExpiresAt) <= now,
  );
  metrics({
    ExpiryLag: due.reduce(
      (lag, m) =>
        Math.max(lag, (now - Date.parse(m.reservationExpiresAt)) / 1000),
      0,
    ),
    UnresolvedIncidents: missions.filter((m) => m.attentionReason).length,
  });
  let released = 0;
  for (const m of due) if (await expire(m.id, options)) released++;
  return { candidates: due.length, released };
}
export async function handler() {
  return sweep();
}
