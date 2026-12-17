import { rows, type Options } from "../api/store";
import { expire, metrics } from "../api/index";
import { Problem } from "../../packages/domain/index";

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
  });
  let released = 0,
    failures = 0;
  for (const m of due) {
    try {
      if (await expire(m.id, options)) released++;
    } catch (error) {
      failures++;
      console.warn(
        JSON.stringify({
          command: "expire",
          missionId: m.id,
          error:
            error instanceof Problem
              ? error.code
              : error instanceof Error
                ? error.name
                : "UnknownError",
        }),
      );
    }
  }
  metrics({ ExpiryCandidateFailures: failures, ExpiredReservations: released });
  // Counting independent statements must never hold up physical release.
  const incidents = await rows("INCIDENT", Infinity);
  metrics({
    UnresolvedIncidents: incidents.filter((i) => i.status === "OPEN").length,
  });
  if (failures)
    throw new Error(
      "Expiry failed for " +
        failures +
        " of " +
        due.length +
        " candidates. Released " +
        released +
        ".",
    );
  return { candidates: due.length, released };
}
export async function handler() {
  return sweep();
}
