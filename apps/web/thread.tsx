import { useState } from "react";
import {
  ArrowRight,
  Check,
  Clock3,
  MapPin,
  Warehouse,
  PackageCheck,
  Flag,
  TriangleAlert,
  CheckCircle2,
} from "lucide-react";
import type { Board } from "../../packages/contracts";
import {
  Activity,
  active,
  age,
  blankets,
  remaining,
  stages,
  stale,
  stamp,
  type Execute,
  type Task,
} from "./ui";

export function Thread({
  t,
  b,
  execute,
  queued,
}: {
  t: Task;
  b: Board;
  execute: Execute;
  queued: boolean;
}) {
  const { l, n, from, to, q, m } = t,
    { role } = b.session,
    vol = role === "volunteer",
    coord = role === "coordinator",
    receiver = role === "receiving";
  const [step, set] = useState(""),
    [quantity, change] = useState(String(q));
  const reserved = m?.state === "RESERVED",
    moving = m?.state === "IN_TRANSIT",
    reported = m?.state === "DELIVERY_REPORTED";
  const choices = b.needs.filter(
    (x) =>
      x.receivingSiteId !== n.receivingSiteId &&
      x.openBalance >= q &&
      x.status === "OPEN" &&
      x.end > b.now &&
      x.validUntil > b.now &&
      x.start <= b.now,
  );
  const proposed = b.needs.find((x) => x.id === m?.proposal?.needId);
  const site = (id: string) => b.locations.find((x) => x.id === id)?.name;
  const version = m?.version ?? 0,
    route = "missions/" + m?.id + "/",
    requirementsRevision = n.requirementsRevision;
  const over = n.openBalance < 0 || n.status !== "OPEN",
    expired = m && m.reservationExpiresAt <= b.now;
  const status = !m
    ? "Suggested match"
    : queued
      ? "Report pending sync"
      : m.attentionReason && active(m)
        ? "Custody awaiting reconciliation"
        : stages[m.state];
  const confirm = step === "receipt" || step === "return";
  const label =
    step === "receipt"
      ? "Confirm receipt"
      : step === "return"
        ? "Confirm full return"
        : step === "propose"
          ? "Send proposal"
          : step === "cancel"
            ? "Release blankets"
            : "Record incident";
  return (
    <div className="thread stack">
      <div className="row spread wrap">
        <h2>{blankets(q)}</h2>
        <span className="badge green">{status}</span>
      </div>
      {!m && (
        <p>
          {l.availableQty} inspected and available · {n.openBalance} requested
          <br />
          Request confirmed {age(b.now, n.confirmedAt)}.{" "}
          {n.urgency === "HIGH" ? "High priority." : ""}
        </p>
      )}
      {m?.attentionReason && (
        <div className="notice warn">
          <TriangleAlert />
          {m.attentionReason} · The incident is recorded for review.
        </div>
      )}
      {stale(t) && (
        <div className="notice warn">
          <b>Request changed at {to.name}</b>
          <p>
            Target {m?.reviewedTargetQty} → {n.targetQty} ·{" "}
            {n.status.toLowerCase()}
          </p>
          {m?.reviewedEnd && m.reviewedEnd !== n.end && (
            <p>
              Window closes {stamp(m.reviewedEnd)} → {stamp(n.end)}
            </p>
          )}
          {reserved
            ? over
              ? "Pause collection. Cancel or contact the coordinator."
              : "Review the new instructions before collection."
            : blankets(q) + " remain assigned. Review the destination."}
        </div>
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
          {!m?.pickupConfirmedAt && <p>{from.instructions}</p>}
          {!m?.pickupConfirmedAt && (
            <small>Available until {stamp(l.end)} IST</small>
          )}
        </li>
        {m && (
          <li>
            <i>
              <Check />
            </i>
            <small>Reserved · {stamp(m.createdAt)}</small>
            <strong>{m.volunteerName}</strong>
            {reserved && (
              <p>
                {expired
                  ? "Deadline passed. Wait for release."
                  : "Collect by " +
                    stamp(m.reservationExpiresAt) +
                    " IST · about " +
                    remaining(b.now, m.reservationExpiresAt) +
                    " min left"}
              </p>
            )}
          </li>
        )}
        <li>
          <i>
            <MapPin />
          </i>
          <small>{m ? "Accepted destination" : "Deliver to"}</small>
          <strong>{to.name}</strong>
          <p>{n.instructions || to.instructions}</p>
          <small>
            {stamp(n.start)} – {stamp(n.end)} IST
          </small>
        </li>
        {m?.deliveryReportedAt && (
          <li>
            <i>
              <Flag />
            </i>
            <strong>Delivery reported</strong>
            <small>Received by server · {stamp(m.deliveryReportedAt)}</small>
          </li>
        )}
        {m?.confirmedBy && (
          <li>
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
      {reported && (
        <p className="notice success">
          Report received. Waiting for the receiving site to confirm.
        </p>
      )}
      {m?.proposal && proposed && (
        <div className="notice warn stack">
          <b>
            Proposed change · {to.name} → {site(proposed.receivingSiteId)}
          </b>
          <p>{m.proposal.reason}</p>
          <p>{proposed.instructions}</p>
          <p>Accept by {stamp(m.proposal.expiresAt)} IST</p>
          <small>
            {stamp(proposed.start)} – {stamp(proposed.end)} IST
          </small>
          <p>
            Capacity is checked on acceptance. The original destination still
            applies.
          </p>
          {m.proposal.expiresAt <= b.now ||
          proposed.openBalance < q ||
          proposed.requirementsRevision !== m.proposal.requirementsRevision ? (
            <b>Ask for a new proposal.</b>
          ) : (
            vol &&
            !queued && (
              <button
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
            )
          )}
        </div>
      )}
      {!m && vol && (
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
            Collect within 15 minutes or before the collection window closes.
            Wait for online confirmation.
          </p>
          <div className="sticky-action">
            <button className="primary">
              Claim pickup <ArrowRight />
            </button>
          </div>
        </form>
      )}
      {!m && !vol && (
        <div className="notice">
          <Clock3 /> Volunteers can claim this match while stock and demand are
          available.
        </div>
      )}
      {m && step && (
        <form
          className="stack inset"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget),
              reason = String(form.get("reason") || "").trim();
            const target = b.needs.find((x) => x.id === form.get("site"));
            let ok = false;
            if (step === "propose" && target)
              ok = await execute(
                "reroute-proposals",
                route + "reroute-proposals",
                {
                  version,
                  needId: target.id,
                  requirementsRevision: target.requirementsRevision,
                  reason,
                },
              );
            if (step === "receipt")
              ok = await execute("receipts", route + "receipts", {
                version,
                confirmed: true,
                ...(coord ? { reason } : {}),
              });
            if (step === "return")
              ok = await execute("returns", route + "returns", {
                version,
                confirmed: true,
                reason,
              });
            if (step === "incident")
              ok = await execute("incidents", route + "incidents", {
                version,
                reason,
                ...(form.get("actual")
                  ? { actualQty: Number(form.get("actual")) }
                  : {}),
              });
            if (step === "cancel")
              ok = await execute("cancel", route + "cancel", { version });
            if (ok) set("");
          }}
        >
          <h3>{label}</h3>
          {step === "propose" && (
            <label>
              New receiving site
              <select required name="site">
                {choices.map((x) => (
                  <option key={x.id} value={x.id}>
                    {site(x.receivingSiteId)} · {x.openBalance} open
                  </option>
                ))}
              </select>
            </label>
          )}
          {step === "incident" && (
            <>
              <p>Custody stays unresolved until receipt or full return.</p>
              <label>
                Actual quantity, if known
                <input name="actual" type="number" min={0} max={10000} />
              </label>
            </>
          )}
          {step === "cancel" && (
            <p>
              Cancel this reservation for {blankets(q)}? Only release items
              still at {from.name}.
            </p>
          )}
          {step !== "cancel" && (!confirm || coord) && (
            <label>
              Reason
              <textarea required name="reason" maxLength={300} />
            </label>
          )}
          {confirm && (
            <label className="row">
              <input type="checkbox" required />
              All {blankets(q)} physically{" "}
              {step === "receipt"
                ? "arrived at " + to.name
                : "returned to " + from.name}
              .
            </label>
          )}
          <button className="primary">{label}</button>
          <button type="button" className="secondary" onClick={() => set("")}>
            Go back
          </button>
        </form>
      )}
      {m && (
        <details>
          <summary>Mission activity</summary>
          <Activity b={b} id={m.id} />
        </details>
      )}
      {m && active(m) && !step && !queued && role !== "public" && (
        <>
          <div className="row wrap">
            {reserved && (vol || coord) && !expired && (
              <button className="text" onClick={() => set("cancel")}>
                Cancel reservation
              </button>
            )}
            {coord && (reported || moving) && (
              <button className="secondary" onClick={() => set("return")}>
                Confirm full return
              </button>
            )}
            <button className="text" onClick={() => set("incident")}>
              <Flag />
              {receiver ? "Report a mismatch" : "Report a problem"}
            </button>
          </div>
          {vol && reserved && !expired && (
            <small>
              Wait for server confirmation before taking the blankets.
            </small>
          )}
          {coord && moving && choices.length === 0 && (
            <small>No other open site can accept the full quantity.</small>
          )}
          <div className="sticky-action stack">
            {vol &&
              reserved &&
              !expired &&
              !over &&
              (stale(t) ? (
                <button
                  className="primary"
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
            {vol && moving && (
              <button
                className="primary"
                onClick={() =>
                  execute("delivery-reports", route + "delivery-reports", {
                    version,
                    needId: n.id,
                    reportedAt: new Date().toISOString(),
                  })
                }
              >
                Report delivery <CheckCircle2 />
              </button>
            )}
            {coord && moving && !!choices.length && (
              <button className="primary" onClick={() => set("propose")}>
                {m.proposal ? "Replace proposal" : "Propose destination"}
              </button>
            )}
            {(receiver || coord) && (moving || reported) && (
              <button
                className={receiver || reported ? "primary" : "secondary"}
                onClick={() => set("receipt")}
              >
                {coord ? "Confirm on site’s behalf" : "Confirm receipt"}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
