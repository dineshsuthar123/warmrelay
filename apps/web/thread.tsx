import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowRight,
  Clock3,
  Warehouse,
  Flag,
  MapPin,
  PackageCheck,
  TriangleAlert,
  Route,
  CloudUpload,
} from "lucide-react";
import type { Board, Need } from "../../packages/contracts";
import {
  Activity,
  Status,
  age,
  blankets,
  remaining,
  stamp,
  type Execute,
} from "./ui";
import {
  active,
  alternate,
  eligibility,
  proposalStatus,
  short,
  site,
  stages,
  stale,
  type Task,
} from "./presentation";

type Props = {
  inspect: (sample: {
    inspect?: number;
    branch?: "accepted" | "proposed";
  }) => void;
  trackDraft?: (id?: string) => void;
  b: Board;
  t: Task;
  execute: Execute;
  queued: boolean;
  disabled: boolean;
  reportDisabled: boolean;
  go: (path: string) => void;
};
type Step = "propose" | "receipt" | "return" | "incident" | "cancel";
type Draft = { step: Step; base: Task; target?: Need; review?: boolean };
const labels = {
  receipt: "Confirm receipt",
  return: "Confirm full return",
  incident: "Record incident",
  cancel: "Release blankets",
  propose: "Send proposal",
};
function Receiving({ b, n }: { b: Board; n: Need }) {
  const loc = site(b, n.receivingSiteId);
  return (
    <>
      <strong>{loc?.name}</strong>
      <p>{n.instructions}</p>
      {loc?.instructions && loc.instructions !== n.instructions && (
        <p>{loc.instructions}</p>
      )}
      <small>
        {stamp(n.start)} – {stamp(n.end)} IST
      </small>
    </>
  );
}
// Browsing a snapshot only changes the highlighted portion of the thread.
function Custody({
  t,
  inspect,
  b,
}: {
  t: Task;
  inspect: Props["inspect"];
  b: Board;
}) {
  const m = t.m!;
  const points: [string, string][] = [["Reserved", m.createdAt]];
  if (m.pickupConfirmedAt) points.push(["Collected", m.pickupConfirmedAt]);
  for (const e of b.activity)
    if (e.missionId === m.id && e.command === "reroute-acceptances")
      points.push([e.message, e.at]);
  if (m.deliveryReportedAt) points.push(["Reported", m.deliveryReportedAt]);
  if (m.receiptConfirmedAt) points.push(["Received", m.receiptConfirmedAt]);
  if (m.returnConfirmedAt) points.push(["Returned", m.returnConfirmedAt]);
  if (m.state === "EXPIRED" || m.state === "CANCELLED")
    points.push([stages[m.state], m.updatedAt]);
  points.sort((a, b) => a[1].localeCompare(b[1]));
  const [key, select] = useState("");
  const index = points.findIndex((p) => p.join() === key),
    last = points.length - 1;
  const at = index < 0 ? last : index;
  const move = (i: number) => {
    select(i === last ? "" : points[i].join());
    inspect({ inspect: i === last ? undefined : i / last });
  };
  if (!last) return null;
  return (
    <div className="stitch-trace">
      <small aria-live="polite">
        {at === last ? "Current" : "Inspecting history"} · {points[at][0]} ·{" "}
        {stamp(points[at][1])} IST
      </small>
      <input
        aria-label="Inspect custody"
        type="range"
        min={0}
        max={last}
        value={at}
        aria-valuetext={points[at].join(" ")}
        onChange={(e) => move(+e.target.value)}
      />
      <div>
        {points.map(([title, atTime], i) => (
          <button
            key={i}
            type="button"
            aria-pressed={at === i}
            onClick={() => move(i)}
          >
            {title}
          </button>
        ))}
      </div>
    </div>
  );
}
function Fork({
  t,
  b,
  n,
  inspect,
}: {
  t: Task;
  b: Board;
  n: Need;
  inspect: Props["inspect"];
}) {
  const [branch, choose] = useState<"accepted" | "proposed">("accepted");
  const point = branch === "accepted" ? t.n : n;
  return (
    <div className="fork">
      {(["accepted", "proposed"] as const).map((key) => (
        <button
          key={key}
          aria-pressed={branch === key}
          type="button"
          onClick={() => {
            choose(key);
            inspect({ branch: key });
          }}
        >
          {key === "accepted"
            ? "Accepted · " + t.to.name
            : "Proposed · " + site(b, n.receivingSiteId)?.name}
        </button>
      ))}
      <p>
        {point.targetQty} requested · {point.inTransitQty + point.reservedQty}{" "}
        committed · {point.fulfilledQty} received
        <br />
        {stamp(point.start)} – {stamp(point.end)} IST
      </p>
    </div>
  );
}
export function Thread({
  b,
  t,
  queued,
  inspect,
  trackDraft,
  execute,
  disabled,
  reportDisabled,
  go,
}: Props) {
  const { l, n, from, to, q, m } = t,
    { role } = b.session,
    vol = role === "volunteer",
    coord = role === "coordinator",
    receiver = role === "receiving";
  const [quantity, change] = useState(String(q)),
    [draft, set] = useState<Draft>(),
    [reason, note] = useState(""),
    [actual, count] = useState("");
  const step = draft?.step,
    target = b.needs.find((x) => x.id === draft?.target?.id);
  const begin = (step?: Step) => {
    inspect({});
    trackDraft?.(step ? t.id : undefined);
    set(step ? { step, base: t } : undefined);
    note("");
    count("");
  };
  const proposal = proposalStatus(b, t);
  const proposed = proposal?.target;
  const valid = !!proposal && !proposal.problem;
  const actionTitle = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (step) actionTitle.current?.focus();
  }, [step, draft?.review]);
  const blocked = eligibility(b.now, n, to);
  const options = b.needs.filter(
    (x) => x.receivingSiteId !== n.receivingSiteId,
  );
  const reserved = m?.state === "RESERVED",
    moving = m?.state === "IN_TRANSIT",
    reported = m?.state === "DELIVERY_REPORTED";
  const expired = !!m && m.reservationExpiresAt <= b.now;
  const changed =
    !!draft &&
    (m?.version !== draft.base.m?.version ||
      n.id !== draft.base.n.id ||
      n.version !== draft.base.n.version ||
      target?.version !== draft.target?.version);
  const legal =
    !!m &&
    active(m) &&
    (step === "propose"
      ? moving
      : step === "cancel"
        ? reserved && !expired
        : step === "incident" || moving || reported);
  const confirm = step === "return" || step === "receipt";
  const route = "missions/" + m?.id + "/",
    version = m?.version ?? 0,
    requirementsRevision = n.requirementsRevision;
  const evidence = (b.incidents ?? []).filter((i) => i.missionId === m?.id);
  const cannotAccept = !!blocked || n.openBalance < 0;
  const invalidTarget = !target || !!alternate(b, l, target, n, q);
  const self = !!m && b.session.activeMissionId === m.id;
  const recovery = coord && step === "propose";
  const localReport = moving && queued;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!step || !legal || changed || disabled || !draft) return;
    let ok = false;
    if (step === "propose") {
      if (!target || invalidTarget) return;
      if (!draft.review) {
        set({ ...draft, review: true });
        return;
      }
      ok = await execute("reroute-proposals", route + "reroute-proposals", {
        version,
        needId: target.id,
        requirementsRevision: target.requirementsRevision,
        reason,
      });
    }
    if (step === "return")
      ok = await execute("returns", route + "returns", {
        version,
        confirmed: true,
        reason,
      });
    if (step === "receipt")
      ok = await execute("receipts", route + "receipts", {
        version,
        confirmed: true,
        ...(coord ? { reason } : {}),
      });
    if (step === "incident")
      ok = await execute("incidents", route + "incidents", {
        version,
        reason,
        ...(actual ? { actualQty: Number(actual) } : {}),
      });
    if (step === "cancel")
      ok = await execute("cancel", route + "cancel", { version });
    if (ok) begin();
  }
  // Keep the next physical step in reach. Read revisions and proposals first.
  const nearby =
    vol &&
    moving &&
    !m?.proposal &&
    !stale(t) &&
    !blocked &&
    !m?.attentionReason;
  const actions = m && !step && active(m) && role !== "public" && (
    <div className={"next stack" + (vol && reported ? " acknowledged" : "")}>
      <h3>{vol ? "Your next step" : "Next step"}</h3>
      {reserved && (
        <p>
          {vol
            ? "Wait for online confirmation before taking any blankets."
            : m.volunteerName + " must confirm collection online."}
        </p>
      )}
      {vol &&
        reserved &&
        !expired &&
        !cannotAccept &&
        (stale(t) ? (
          <button
            className="primary"
            disabled={disabled}
            onClick={() =>
              execute("review-need", route + "review-need", {
                version,
                requirementsRevision,
              })
            }
          >
            Accept revised request
          </button>
        ) : (
          <button
            className="primary"
            disabled={disabled}
            onClick={() =>
              execute("pickup", route + "pickup", {
                version,
                requirementsRevision,
              })
            }
          >
            Confirm collection <ArrowRight />
          </button>
        ))}
      {reported && (
        <p>
          {vol
            ? to.name +
              " must confirm the physical count of " +
              blankets(q) +
              ". Your mission stays open until then."
            : "Check all " +
              blankets(q) +
              " in person. Report any mismatch before confirming."}
        </p>
      )}
      {vol &&
        moving &&
        (queued ? (
          <p>
            Keep this device until the server acknowledges your report.{" "}
            {to.name} still needs to confirm receipt.
          </p>
        ) : (
          <>
            <p>
              Only report a full handoff at {to.name}.{" "}
              {valid
                ? "Accept the proposed change above if you are going elsewhere."
                : ""}
            </p>
            <button
              className={valid ? "secondary" : "primary"}
              disabled={reportDisabled}
              onClick={() =>
                execute("delivery-reports", route + "delivery-reports", {
                  version,
                  needId: n.id,
                  reportedAt: new Date().toISOString(),
                })
              }
            >
              Report delivery
            </button>
          </>
        ))}
      {coord && moving && (
        <button className="primary" onClick={() => begin("propose")}>
          {m.proposal ? "Replace proposal" : "Propose destination"}
        </button>
      )}
      {(receiver || coord) && self && (moving || reported) && (
        <p className="warning">
          Another authorized person must confirm your handoff.
        </p>
      )}
      {(receiver || coord) && !self && (moving || reported) && (
        <button
          className={receiver || reported ? "primary" : "secondary"}
          onClick={() => begin("receipt")}
        >
          {coord ? "Confirm on site’s behalf" : "Confirm receipt"}
        </button>
      )}
      <div className="row wrap">
        {reserved && (vol || coord) && !expired && (
          <button className="text" onClick={() => begin("cancel")}>
            Cancel reservation
          </button>
        )}
        {coord && !self && (reported || moving) && (
          <button className="text" onClick={() => begin("return")}>
            Confirm full return
          </button>
        )}
        <button className="text" onClick={() => begin("incident")}>
          <Flag />
          {receiver ? "Report a mismatch" : "Report a problem"}
        </button>
      </div>
    </div>
  );
  return (
    <div className={"thread stack" + (recovery ? " recovery" : "")}>
      <div className="handoff-context stack">
        {recovery && <h3 className="eyebrow">Current handoff</h3>}
        <div className="row spread wrap">
          <h2>{blankets(q)}</h2>
          {localReport ? (
            <span className="status amber">
              <CloudUpload />
              Sync pending
            </span>
          ) : m ? (
            <Status m={m} />
          ) : (
            <span className="badge">Possible match</span>
          )}
        </div>
        {m ? (
          <div className="row spread wrap">
            <small>Mission #{short(m.id)}</small>
            <b>
              {moving && !localReport
                ? "Held by "
                : reserved
                  ? "Reserved by "
                  : "Volunteer · "}
              {m.volunteerName}
            </b>
          </div>
        ) : (
          <p>
            {l.availableQty} inspected and available · {n.openBalance}{" "}
            unassigned
            <br />
            Request confirmed {age(b.now, n.confirmedAt)}.{" "}
            {n.urgency === "HIGH" ? "High priority." : ""}
          </p>
        )}
        {m?.attentionReason && (
          <div className="notice warn">
            <TriangleAlert />
            {active(m) || coord ? m.attentionReason : "Evidence needs review"} ·
            Recorded for review
          </div>
        )}
        {m && active(m) && (stale(t) || blocked) && (
          <div className="notice warn stack">
            <b>Request changed at {to.name}</b>
            {m.reviewedTargetQty !== undefined &&
              m.reviewedTargetQty !== n.targetQty && (
                <p>
                  Requested blankets · {m.reviewedTargetQty} → {n.targetQty}
                </p>
              )}
            {m.reviewedEnd && m.reviewedEnd !== n.end && (
              <p>
                Closes {stamp(m.reviewedEnd)} → {stamp(n.end)}
              </p>
            )}
            <p>
              {blocked ||
                (reserved
                  ? "Review the current request and instructions."
                  : "")}{" "}
              {reserved
                ? cannotAccept
                  ? "Pause pickup. Release the reservation or contact the coordinator."
                  : "Review before collecting."
                : localReport
                  ? "Check the saved report with the coordinator before changing plans."
                  : moving
                    ? m.volunteerName +
                      " still holds " +
                      blankets(q) +
                      (recovery ? "." : ". Review the destination.")
                    : "Check the count before confirming receipt."}
            </p>
          </div>
        )}
        {nearby && actions}
        {m?.proposal && moving && proposed && !step && (
          <Fork
            key={m.proposal.id}
            t={t}
            b={b}
            n={proposed}
            inspect={inspect}
          />
        )}
        <ol className="timeline">
          <li>
            <i>
              <Warehouse />
            </i>
            <small>
              {m?.pickupConfirmedAt
                ? "Collected · " + stamp(m.pickupConfirmedAt)
                : "Collect from"}
            </small>
            <strong>{from.name}</strong>
            {!m?.pickupConfirmedAt ? (
              <>
                <p>{from.instructions}</p>
                <small>Available until {stamp(l.end)} IST</small>
              </>
            ) : (
              <details>
                <summary>Collection instructions</summary>
                <p>{from.instructions || "No additional instructions."}</p>
              </details>
            )}
            {reserved && m && (
              <b className="deadline">
                {expired
                  ? "Deadline passed. Wait for release."
                  : "Collect by " +
                    stamp(m.reservationExpiresAt) +
                    " IST · " +
                    remaining(b.now, m.reservationExpiresAt) +
                    " min left"}
              </b>
            )}
          </li>
          <li>
            <i>
              <MapPin />
            </i>
            <small>{m ? "Accepted destination" : "Deliver to"}</small>
            <Receiving b={b} n={n} />
          </li>
          {m?.deliveryReportedAt && (
            <li className="report">
              <i>
                <Flag />
              </i>
              <strong>
                Report received{reported ? " · awaiting receipt" : ""}
              </strong>
              <small>
                Recorded by server · {stamp(m.deliveryReportedAt)} IST
              </small>
            </li>
          )}
          {m?.confirmedBy && (
            <li className="confirmation">
              <i>
                <PackageCheck />
              </i>
              <strong>
                {m.state === "RETURNED" ? "Return" : "Receipt"} confirmed by{" "}
                {m.confirmedBy}
              </strong>
              <small>
                {stamp(
                  m.receiptConfirmedAt || m.returnConfirmedAt || m.updatedAt,
                )}{" "}
                IST
              </small>
            </li>
          )}
        </ol>
        {m?.proposal && moving && (
          <div className={"proposed stack" + (!valid ? " invalid" : "")}>
            <b>
              <Route />{" "}
              {valid ? "Proposed destination" : "Proposal unavailable"}
            </b>
            {valid && proposed && (
              <div>
                <Receiving b={b} n={proposed} />
              </div>
            )}
            {!valid ? (
              <p>
                {proposed && (
                  <strong>{site(b, proposed.receivingSiteId)?.name} · </strong>
                )}
                {proposal?.problem}. {to.name} remains the accepted destination.{" "}
                {coord
                  ? "Review alternatives and replace the proposal."
                  : "Ask the coordinator to review alternatives."}
              </p>
            ) : (
              <>
                <p>{m.proposal.reason}</p>
                <p>
                  {to.name} remains the accepted destination. {m.volunteerName}{" "}
                  can accept by {stamp(m.proposal.expiresAt)} IST. Capacity is
                  checked again at acceptance.
                </p>
                {vol && !queued && !step && (
                  <button
                    disabled={disabled}
                    className="primary"
                    onClick={() =>
                      execute(
                        "reroute-acceptances",
                        route + "reroute-acceptances",
                        { version, proposalId: m.proposal!.id },
                      )
                    }
                  >
                    Accept destination
                  </button>
                )}
              </>
            )}
          </div>
        )}
        {recovery && moving && !changed && (
          <p className="plan-note">
            <strong>{to.name} stays accepted.</strong> {m.volunteerName} must
            accept a new site first. Sending a proposal holds no capacity.
          </p>
        )}
      </div>
      {!m &&
        (vol ? (
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              void execute("reserve", "missions", {
                lotId: l.id,
                needId: n.id,
                quantity: Number(quantity),
                requirementsRevision,
              });
            }}
          >
            <label>
              Quantity to collect
              <input
                type="number"
                required
                min={1}
                max={q}
                value={quantity}
                onChange={(e) => change(e.target.value)}
              />
            </label>
            <p>
              Collect within 15 minutes or before the window closes. Wait for
              online confirmation.
            </p>
            <button className="primary" disabled={disabled}>
              Claim pickup <ArrowRight />
            </button>
          </form>
        ) : (
          <div className="notice">
            <Clock3 />
            Volunteers can claim this match while stock and demand are
            available.
          </div>
        ))}
      {!nearby && actions}
      {m && !step && <Custody b={b} t={t} inspect={inspect} />}
      {m && step && draft && (
        <form className="stack action" onSubmit={submit}>
          <h3 ref={actionTitle} tabIndex={-1}>
            {step === "propose"
              ? draft.review
                ? "Compare destinations"
                : "Choose a destination"
              : labels[step]}
          </h3>
          {step === "propose" &&
            (!draft.review ? (
              <fieldset className="stack">
                <legend>Alternatives for {blankets(q)}</legend>
                {options.map((x) => {
                  const problem = alternate(b, l, x, n, q);
                  return (
                    <label key={x.id} className="destination">
                      <input
                        type="radio"
                        value={x.id}
                        name="site"
                        disabled={!!problem}
                        required
                        checked={draft.target?.id === x.id}
                        onChange={() => set({ ...draft, target: x })}
                      />
                      <span>
                        <span className="row spread wrap">
                          <b>{site(b, x.receivingSiteId)?.name}</b>
                          <b>{Math.max(0, x.openBalance)} open</b>
                        </span>
                        <span className={problem ? "warning" : "eligible"}>
                          {problem || "Eligible for all " + q + " blankets"}
                        </span>
                        <small>
                          {stamp(x.start)} – {stamp(x.end)} IST
                        </small>
                        <small>
                          Confirmed {age(b.now, x.confirmedAt)} · Valid to{" "}
                          {stamp(x.validUntil)}
                        </small>
                        <span>
                          {x.instructions ||
                            site(b, x.receivingSiteId)?.instructions}
                        </span>
                        {x.instructions &&
                          site(b, x.receivingSiteId)?.instructions !==
                            x.instructions && (
                            <span>
                              {site(b, x.receivingSiteId)?.instructions}
                            </span>
                          )}
                      </span>
                    </label>
                  );
                })}
                {!options.some((x) => !alternate(b, l, x, n, q)) && (
                  <p>
                    No other site can receive the full quantity. Keep custody
                    recorded and contact the site to review its request.
                  </p>
                )}
              </fieldset>
            ) : (
              <div className="proposed stack">
                <div>
                  <small>Accepted destination</small>
                  <Receiving b={b} n={n} />
                </div>
                {target && (
                  <div>
                    <small>Proposed destination</small>
                    <Receiving b={b} n={target} />
                  </div>
                )}
                <div>
                  <small>Reason</small>
                  <p>{reason}</p>
                </div>
                <b>
                  {m.volunteerName} must accept before the destination changes.
                </b>
                <p>
                  This proposal holds no capacity. We check availability again
                  on acceptance.
                </p>
                {invalidTarget && (
                  <p role="alert">
                    This destination is unavailable. Choose another site.
                  </p>
                )}
                <button
                  type="button"
                  className="secondary"
                  onClick={() => set({ ...draft, review: false })}
                >
                  Edit proposal
                </button>
              </div>
            ))}
          {step === "incident" && (
            <>
              <p>
                {active(m)
                  ? "Record what happened. A partial count cannot settle this handoff. Only full receipt or return closes custody."
                  : "The handoff has closed. These notes were never submitted."}
              </p>
              <label>
                Actual quantity, if known
                <input
                  value={actual}
                  onChange={(e) => count(e.target.value)}
                  type="number"
                  min={0}
                  max={10000}
                />
              </label>
            </>
          )}
          {step === "cancel" && (
            <p>
              Release {blankets(q)} only if they are still at {from.name}.
            </p>
          )}
          {step !== "cancel" && (!confirm || coord) && !draft.review && (
            <label>
              Reason
              <textarea
                name="reason"
                required
                maxLength={300}
                value={reason}
                onChange={(e) => note(e.target.value)}
              />
            </label>
          )}
          {confirm && (
            <label className="row">
              <input key={version + "-" + n.version} type="checkbox" required />
              All {blankets(q)} physically{" "}
              {step === "receipt"
                ? "arrived at " + to.name
                : "returned to " + from.name}
              .
            </label>
          )}
          {changed && (
            <div className="notice warn stack" role="alert">
              <b>Handoff changed while editing</b>
              <p>
                {draft.base.m!.state !== m.state || draft.base.n.id !== n.id ? (
                  <>
                    {stages[draft.base.m!.state]} at {draft.base.to.name} →{" "}
                    {stages[m.state]} at {to.name}.
                  </>
                ) : (
                  <>
                    Still {stages[m.state].toLowerCase()} · {to.name}. Check the
                    latest handoff and activity before continuing.
                  </>
                )}
                {draft.base.n.targetQty !== n.targetQty && (
                  <>
                    {" "}
                    Requested blankets {draft.base.n.targetQty} → {n.targetQty}.
                  </>
                )}
              </p>
              {draft.base.n.instructions !== n.instructions && (
                <p>
                  Instructions · {draft.base.n.instructions || "None"} →{" "}
                  {n.instructions || "None"}
                </p>
              )}
              {draft.base.n.end !== n.end && (
                <p>
                  Receiving closes · {stamp(draft.base.n.end)} → {stamp(n.end)}{" "}
                  IST
                </p>
              )}
              {draft.base.m?.proposal?.id !== m.proposal?.id && (
                <p>
                  The proposed plan changed. Check the current destination
                  above.
                </p>
              )}
              {draft.target &&
                draft.target.instructions !== target?.instructions && (
                  <p>
                    Proposed instructions ·{" "}
                    {draft.target.instructions || "None"} →{" "}
                    {target?.instructions || "None"}
                  </p>
                )}
              {draft.target && (
                <p>
                  Alternative availability · {draft.target.openBalance} →{" "}
                  {target?.openBalance ?? "unavailable"}
                </p>
              )}
              {legal ? (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => set({ step, base: t, target })}
                >
                  Review latest version
                </button>
              ) : (
                <p>
                  This action no longer applies. Copy your notes before
                  discarding.
                </p>
              )}
            </div>
          )}
          <button
            className="primary"
            disabled={
              disabled ||
              changed ||
              !legal ||
              (step === "propose" && invalidTarget)
            }
          >
            {step === "propose" && !draft.review
              ? "Review proposal"
              : labels[step]}
          </button>
          <button className="text" type="button" onClick={() => begin()}>
            Discard and go back
          </button>
        </form>
      )}
      {evidence.map((i) => (
        <button
          key={i.id}
          className="secondary"
          onClick={() => go("incident/" + i.id)}
        >
          Incident #{short(i.id)} · {i.status.toLowerCase()}
        </button>
      ))}
      {m && (
        <details>
          <summary>Mission activity</summary>
          <small>Reserved {stamp(m.createdAt)} IST</small>
          <Activity b={b} id={m.id} />
        </details>
      )}
    </div>
  );
}
