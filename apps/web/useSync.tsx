import { useEffect, useRef, useState } from "react";
import { WifiOff, X } from "lucide-react";
import { commands, type Board, type Result } from "../../packages/contracts";
import { actor, cacheReady, Failure, login, send, type Intent } from "./data";
import {
  automaticLimit,
  canReplay,
  clearPending,
  failedAttempt,
  outbox,
  quarantine,
  readPending,
  savePending,
  type Local,
} from "./persistence";
import { stamp, type Execute } from "./ui";
import { short } from "./presentation";

type Options = {
  b: Board;
  refresh: () => Promise<Board | undefined>;
  online: boolean;
  auth: boolean;
  revision: number;
  onSaved: (op: Intent, result: Result, next?: Board) => void;
  onConflict: (fresh?: Board) => void;
};
const sessionStarted = Date.now();
function nextAlternative(fresh?: Board) {
  const first = fresh?.suggestions[0];
  if (!first || !fresh) return "";
  const lot = fresh.lots.find((x) => x.id === first.lotId);
  const need = fresh.needs.find((x) => x.id === first.needId);
  const from = fresh.locations.find((x) => x.id === lot?.collectionPointId);
  const to = fresh.locations.find((x) => x.id === need?.receivingSiteId);
  return from && to
    ? " " +
        first.quantity +
        " blankets are still available at " +
        from.name +
        " for " +
        to.name +
        "."
    : "";
}
function acknowledgement(result: Result, next?: Board) {
  if (!next)
    return "The server saved the action. Refresh for current status before taking another step.";
  const mission = next.missions.find((x) => x.id === result.id);
  switch (result.command) {
    case "delivery-reports":
      if (result.outcome === "INCIDENT")
        return "The original report conflicts with the handoff. Incident recorded for review.";
      if (mission?.state === "DELIVERED" && result.outcome === "DELIVERED")
        return "Already confirmed received.";
      return mission?.state === "DELIVERY_REPORTED"
        ? "Report received. Waiting for the receiving site to confirm."
        : "";
    case "reserve":
      return mission?.state === "RESERVED" &&
        mission.reservationExpiresAt > next.now
        ? "Pickup reserved. Confirm collection online."
        : "";
    case "pickup":
      return "Collection confirmed online.";
    case "receipts":
      return "Receipt confirmed.";
    case "returns":
      return "Full physical return confirmed.";
    case "incidents":
      return "Incident recorded. Review the handoff.";
    case "dispositions":
      return "Review saved. Physical counts remain unchanged.";
    case "reroute-acceptances":
      return "Destination updated. Follow the accepted instructions.";
    case "reroute-proposals":
      return mission?.proposal && mission.proposal.expiresAt > next.now
        ? "Proposal sent. The volunteer must accept before the destination changes."
        : "";
    default:
      return "Change saved.";
  }
}
function retryable(error: unknown) {
  return (
    !(error instanceof Failure) ||
    (error.status >= 500 && error.code !== "WORKSPACE_LIMIT") ||
    [408, 429].includes(error.status)
  );
}
function requiresSignIn(op?: Intent) {
  return op?.sync?.state === "auth" && sessionStarted <= op.sync.lastAttempt;
}
function status(op: Intent) {
  if (requiresSignIn(op))
    return "Sign in as the same volunteer to send your report. Automatic sending is paused.";
  if (op.sync?.state === "rejected") {
    if (op.sync.code === "DESTINATION_CHANGED")
      return "Destination disputed. Check activity and review the original site with the coordinator before retrying.";
    if (op.sync.code === "IDEMPOTENCY_KEY_REUSED")
      return "The operation key conflicts with another action. Review activity with the coordinator.";
    if (op.sync.code === "MISSION_STATE_CONFLICT")
      return "The handoff changed. Check the latest custody record with the coordinator before retrying.";
    if (op.sync.code === "FORBIDDEN")
      return "This account cannot submit the report. Contact the coordinator to check your access.";
    return "The server rejected this report. Automatic sending is paused. Check activity with the coordinator before retrying.";
  }
  if (Date.now() - op.created >= automaticLimit)
    return "Automatic sending paused after 24 hours. Verify the original destination before you try again.";
  return "Pending sync. Reconnect to send the original report.";
}
function value(entry?: Local<Intent>) {
  return entry?.state === "ready" ? entry.value : undefined;
}

export function useSync({
  b,
  refresh,
  online,
  auth,
  revision,
  onSaved,
  onConflict,
}: Options) {
  const who = actor(b),
    vol = b.session.role === "volunteer",
    preview = b.session.role === "public";
  const [pending, setPending] = useState<Local<Intent>>(() =>
    preview ? { state: "ready" } : readPending(who, true),
  );
  const [reports, setReports] = useState<Local<Intent> | undefined>(
    vol ? undefined : { state: "ready" },
  );
  const [message, say] = useState<string | Result>(""),
    [busy, working] = useState(""),
    [cache, setCache] = useState(true);
  const [choice, confirm] = useState<"discard" | "archive">(),
    [retry, probe] = useState(0);
  const [needsLogin, reauth] = useState(false),
    [stale, markStale] = useState(false);
  const [sending, setSending] = useState(false);
  const uncertain = value(pending),
    queued = value(reports);
  const lock = useRef(false),
    alive = useRef(true),
    generation = useRef(0);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    markStale(false);
  }, [revision]);
  useEffect(() => {
    confirm(undefined);
  }, [queued?.key, pending.state, reports?.state]);
  useEffect(() => {
    if (!message || uncertain || !online) return;
    const deadline =
      typeof message !== "string" && message.command === "reserve"
        ? b.missions.find((x) => x.id === message.id)?.reservationExpiresAt
        : undefined;
    const lifetime = deadline
      ? Math.min(12_000, Date.parse(deadline) - Date.parse(b.now))
      : 12_000;
    const timer = setTimeout(() => say(""), lifetime);
    return () => clearTimeout(timer);
  }, [message, uncertain, online]);

  // Every foreground read observes cross-tab changes. A local read failure
  // is an unknown outbox, never an empty one. Never retry a pending pickup here.
  useEffect(() => {
    if (preview || lock.current) return;
    const epoch = ++generation.current;
    const p = readPending(who, true);
    setPending(p);
    if (!vol) return;
    void cacheReady(who).then((ok) => {
      if (epoch === generation.current) setCache(ok);
    });
    void outbox(who).then(({ entry }) => {
      if (!alive.current || lock.current || generation.current !== epoch)
        return;
      setReports(entry);
      const op = value(entry);
      if (
        op &&
        p.state === "ready" &&
        !p.value &&
        online &&
        !auth &&
        !document.hidden &&
        canReplay(op, Date.now(), sessionStarted)
      ) {
        void transmit(op, "automatic");
      }
    });
    return () => {
      generation.current++;
    };
  }, [who, revision, online, auth, retry]);

  // Wake for the due attempt as well as board refreshes. Timer never authorizes
  // a write. The IndexedDB claim re-checks identity, ages, leases and backoff.
  const due = queued?.sync?.nextAttempt;
  useEffect(() => {
    if (
      !queued ||
      !due ||
      !online ||
      auth ||
      !["retry", "sending"].includes(queued.sync!.state) ||
      Date.now() - queued.created >= automaticLimit
    )
      return;
    const delay = due - Date.now();
    if (delay <= 0) return;
    const timer = setTimeout(() => probe((v) => v + 1), delay + 10);
    return () => clearTimeout(timer);
  }, [due, online, auth, queued?.key, queued?.sync?.state]);

  const blocked =
    preview ||
    !!busy ||
    !!queued ||
    !!uncertain ||
    stale ||
    reports?.state !== "ready" ||
    pending.state !== "ready";
  const disabled = blocked || !online || auth;
  const reportDisabled = blocked || !vol;

  async function saved(op: Intent, result: Result, notify: boolean) {
    if (!alive.current) return;
    const next = await refresh();
    if (!alive.current || (next && actor(next) !== who)) return;
    markStale(!next);
    if (vol && next) void cacheReady(who).then(setCache);
    if (notify) onSaved(op, result, next);
    // A poll can advance custody before the temporary notice expires.
    // Derive its text from the latest board on every render.
    say(next ? result : acknowledgement(result));
  }
  async function transmit(
    op: Intent,
    mode: "automatic" | "capture" | "manual",
  ) {
    if (lock.current || !vol || op.actor !== who) return false;
    lock.current = true;
    generation.current++;
    working(
      mode === "capture"
        ? "Saving report on this device…"
        : "Checking saved report…",
    );
    say("");
    try {
      const prepared = await outbox(who, mode, op, sessionStarted);
      setReports(prepared.entry);
      const attempt = prepared.send;
      if (!attempt) {
        if (prepared.entry.state !== "ready")
          say(
            mode === "capture"
              ? "Could not save this report. Check device storage before trying again."
              : "Could not verify the saved report. Check device storage.",
          );
        else if (mode === "capture")
          say("Another report is pending. Sync it before continuing.");
        else if (!prepared.entry.value) await refresh();
        return false;
      }
      // This transition follows a committed local transaction. A failing
      // network request retains the same body, key, actor and original site.
      if (!alive.current) return false;
      working("Sending report…");
      setSending(true);
      let result: Result;
      try {
        result = await send(attempt);
      } catch (error) {
        const kind =
          error instanceof Failure && error.status === 401
            ? "auth"
            : retryable(error)
              ? "retry"
              : "rejected";
        const updated = failedAttempt(
          attempt,
          kind,
          error instanceof Failure ? error.code : undefined,
        );
        const outcome = await outbox(who, "failed", updated);
        setReports(outcome.entry);
        if (kind === "auth") await refresh();
        if (outcome.entry.state !== "ready")
          say(
            "The report was saved, but this tab could not verify its retry status. Restore device storage.",
          );
        return false;
      }
      const completed = await outbox(who, "complete", attempt);
      setReports(completed.entry);
      await saved(attempt, result, mode === "capture");
      if (completed.entry.state !== "ready")
        say(
          "Report received. Restore device storage to verify removal of the local copy.",
        );
      return true;
    } finally {
      setSending(false);
      working("");
      lock.current = false;
    }
  }
  async function commit(op: Intent, replay = false) {
    if (lock.current || op.actor !== who || preview) return false;
    lock.current = true;
    generation.current++;
    working(
      op.command === "reserve"
        ? "Checking availability…"
        : op.command === "pickup"
          ? "Checking collection with the server…"
          : "Saving…",
    );
    say("");
    reauth(false);
    try {
      if (vol) {
        const { entry } = await outbox(who);
        setReports(entry);
        if (entry.state !== "ready" || entry.value) return false;
      }
      const slot = savePending(op);
      setPending(slot);
      if (slot.state !== "ready" || slot.value?.key !== op.key) return false;
      if (!alive.current) return false;
      let result: Result;
      try {
        result = await send(slot.value);
      } catch (error) {
        if (
          retryable(error) ||
          (error instanceof Failure && error.status === 401)
        ) {
          if (error instanceof Failure && error.status === 401) {
            reauth(true);
            await refresh();
          }
          return false;
        }
        setPending(clearPending(op));
        const fresh = await refresh();
        if (!alive.current || (fresh && actor(fresh) !== who)) return false;
        const detail =
          error instanceof Failure
            ? error.message
            : "Check the current handoff before continuing.";
        if (op.command === "reserve") {
          onConflict(fresh);
          say(detail + nextAlternative(fresh));
        } else say(detail);
        return false;
      }
      setPending(clearPending(op));
      await saved(op, result, op.command !== "locations" || replay);
      return true;
    } finally {
      working("");
      lock.current = false;
    }
  }
  const execute: Execute = async (command, path, body) => {
    const report = command === "delivery-reports";
    if (lock.current || (report ? reportDisabled : disabled)) return false;
    const input = commands[command].safeParse(body);
    if (!input.success) {
      say("Check the required fields, counts and times.");
      return false;
    }
    const op: Intent = {
      format: 1,
      command,
      path,
      body: input.data,
      key: crypto.randomUUID(),
      created: Date.now(),
      actor: who,
    };
    if (report) {
      const mission = b.missions.find(
        (m) => m.id === b.session.activeMissionId,
      );
      if (
        !mission ||
        mission.state !== "IN_TRANSIT" ||
        !mission.pickupConfirmedAt ||
        path !== "missions/" + mission.id + "/delivery-reports" ||
        mission.currentNeedId !== op.body.needId ||
        mission.version !== op.body.version
      ) {
        say(
          "Review the collected handoff and accepted destination before reporting delivery.",
        );
        return false;
      }
      return transmit(op, "capture");
    }
    return commit(op);
  };
  const invalid =
    reports?.state === "recovery-required" ||
    pending.state === "recovery-required";
  const unavailable =
    reports?.state === "degraded" || pending.state === "degraded";
  const loginRequired = auth || needsLogin || requiresSignIn(queued);
  const announcement =
    typeof message === "string" ? message : acknowledgement(message, b);
  const reportSite = b.needs.find(
    (n) => n.id === queued?.body.needId,
  )?.receivingSiteId;
  const destination = b.locations.find((l) => l.id === reportSite)?.name;
  const retryStorage = () => {
    confirm(undefined);
    probe((x) => x + 1);
    void refresh();
  };
  const notice = (
    <div className="notices" role="status" aria-live="polite">
      {loginRequired ? (
        <div className="notice warn">
          <span>Session expired. Sign in again with the original account.</span>
          <button className="text" onClick={login}>
            Sign in
          </button>
        </div>
      ) : (
        !online &&
        !queued && (
          <div className="notice warn">
            <WifiOff />
            <span>
              Offline or service unavailable. Showing saved information.
            </span>
            <button className="text" onClick={() => void refresh()}>
              Retry connection
            </button>
          </div>
        )
      )}
      {unavailable && (
        <div className="notice warn">
          <span>
            {pending.state === "degraded"
              ? "Session storage unavailable. Enable storage for this tab to protect pending actions."
              : "Device storage unavailable. A report may already be pending. Allow browser storage and check free space before continuing."}
          </span>
          <button className="text" onClick={retryStorage}>
            Retry storage
          </button>
        </div>
      )}
      {invalid && (
        <div className="notice warn">
          <b>Saved action needs review</b>
          <span>
            We couldn’t validate this device record. It is preserved and won’t
            be sent. Check activity with your coordinator.
          </span>
          <button className="text" onClick={retryStorage}>
            Retry storage
          </button>
          {choice === "archive" ? (
            <div className="stack">
              <p>
                Only set it aside after checking server history and reconciling
                the handoff. The original stays in this browser for support.
              </p>
              <button
                className="secondary"
                onClick={async () => {
                  const ok = await quarantine(
                    who,
                    pending.state !== "recovery-required",
                  );
                  say(
                    ok
                      ? "Saved record set aside for manual review."
                      : "Could not set the record aside. Keep it on this device and contact the coordinator.",
                  );
                  retryStorage();
                }}
              >
                I checked activity · Set aside
              </button>
              <button className="text" onClick={() => confirm(undefined)}>
                Keep record
              </button>
            </div>
          ) : (
            <button className="text" onClick={() => confirm("archive")}>
              Review saved action
            </button>
          )}
        </div>
      )}
      {!cache && !unavailable && !invalid && (
        <div className="notice warn">
          <span>
            Offline instructions unavailable. Keep this page open and check
            device storage.
          </span>
          <button className="text" onClick={retryStorage}>
            Retry storage
          </button>
        </div>
      )}
      {announcement && (
        <div className="notice spread dismissible">
          <span>{announcement}</span>
          <button className="icon" aria-label="Dismiss" onClick={() => say("")}>
            <X />
          </button>
        </div>
      )}
      {uncertain && !busy && (
        <div className="notice warn">
          <span>
            Outcome unknown.{" "}
            {uncertain.command === "pickup"
              ? "Do not take the blankets yet. "
              : ""}
            The server may have saved this action.
          </span>
          <button
            className="secondary"
            disabled={!!queued || unavailable || invalid || loginRequired}
            onClick={() => void commit(uncertain, true)}
          >
            Check and retry safely
          </button>
        </div>
      )}
      {queued && (
        <div className="notice warn report-notice">
          <b>Saved on this device</b>
          <span>{sending ? "Sending report…" : status(queued)}</span>
          <small>
            #{short(queued.path.split("/")[1])} ·{" "}
            {destination ?? "Need " + short(String(queued.body.needId))} ·{" "}
            {stamp(String(queued.body.reportedAt))} IST
          </small>
          {!sending && (
            <>
              <button
                className="text"
                disabled={
                  !!busy ||
                  loginRequired ||
                  !!uncertain ||
                  unavailable ||
                  invalid
                }
                onClick={() => void transmit(queued, "manual")}
              >
                Try now
              </button>
              {choice === "discard" ? (
                <div className="stack">
                  <p>
                    Confirm with the coordinator first. A sent report could
                    already be on the server. Discarding this copy cannot undo a
                    server action.
                  </p>
                  <button
                    className="secondary"
                    disabled={!!busy}
                    onClick={async () => {
                      const { entry } = await outbox(who, "discard", queued);
                      setReports(entry);
                      confirm(undefined);
                      if (entry.state === "ready" && entry.value)
                        say(
                          "This report has changed or is sending. Check again before discarding.",
                        );
                    }}
                  >
                    Discard device copy
                  </button>
                  <button className="text" onClick={() => confirm(undefined)}>
                    Keep report
                  </button>
                </div>
              ) : (
                <button
                  className="text"
                  disabled={!!busy}
                  onClick={() => confirm("discard")}
                >
                  Manage report
                </button>
              )}
            </>
          )}
        </div>
      )}
      {busy && !sending && <div className="notice">{busy}</div>}
    </div>
  );
  return {
    execute,
    disabled,
    queued,
    uncertain,
    notice,
    say,
    busy,
    sending,
    recovering: !!(invalid || unavailable || loginRequired || stale),
    reportDisabled,
  };
}
