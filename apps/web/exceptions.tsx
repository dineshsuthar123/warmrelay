import { useState } from "react";
import { ChevronRight, ShieldAlert, CheckCheck } from "lucide-react";
import type { Incident, Board, Mission } from "../../packages/contracts";
import { site, short, contains, stages } from "./presentation";
import {
  Activity,
  Empty,
  StableList,
  blankets,
  stamp,
  type Execute,
} from "./ui";
import type { ViewProps, Nav } from "./board";

function destination(b: Board, id: string) {
  const n = b.needs.find((x) => x.id === id);
  return n
    ? (site(b, n.receivingSiteId)?.name ?? "Unavailable")
    : "Unavailable";
}
function Flag({ i }: { i: Incident }) {
  return i.status === "OPEN" ? (
    <span className="badge amber">
      <ShieldAlert /> Open
    </span>
  ) : (
    <span className="badge reviewed">
      <CheckCheck /> Reviewed
    </span>
  );
}
export function Exceptions({ b, term, clear, go }: ViewProps) {
  const rows = b.incidents
    .filter((i) => {
      const m = b.missions.find((x) => x.id === i.missionId);
      return contains(
        term,
        i.actor,
        i.id,
        i.missionId,
        m?.lotId,
        m?.volunteerName,
        destination(b, i.currentNeedId),
        destination(b, i.reportedNeedId),
      );
    })
    .sort(
      (a, c) => a.status.localeCompare(c.status) || c.at.localeCompare(a.at),
    );
  const open = rows.filter((i) => i.status === "OPEN"),
    affected = new Map(open.map((i) => [i.missionId, i.quantity]));
  return (
    <section className="stack">
      <h1>Exceptions</h1>
      <p>
        {term ? "Matching records · " : ""}
        {open.length} open incident{open.length === 1 ? "" : "s"} across{" "}
        {affected.size} handoff{affected.size === 1 ? "" : "s"} ·{" "}
        {blankets([...affected.values()].reduce((a, v) => a + v, 0))} referenced
      </p>
      {!rows.length ? (
        <Empty reset={term ? clear : undefined}>
          {term
            ? "No reports match that search."
            : "No incidents recorded. Discrepancies will appear here for review."}
        </Empty>
      ) : (
        <StableList
          className="surface"
          items={rows}
          render={(i) => (
            <button
              className="incident-row stack"
              key={i.id}
              onClick={() => go("incident/" + i.id)}
            >
              <span className="row spread wrap">
                <b>
                  {blankets(i.quantity)} · {destination(b, i.currentNeedId)}
                </b>
                <Flag i={i} />
              </span>
              <span>{i.reason}</span>
              <small className="row spread">
                {i.actor} · {stamp(i.at)} IST · Mission #{short(i.missionId)}
                <ChevronRight />
              </small>
            </button>
          )}
        />
      )}
    </section>
  );
}
export function IncidentReview({
  b,
  i,
  m,
  execute,
  disabled,
  go,
}: {
  b: Board;
  i: Incident;
  m: Mission;
  execute: Execute;
  disabled: boolean;
  go: Nav;
}) {
  const [reason, set] = useState("");
  const [draft, edit] = useState<{
    version: number;
    missionVersion: number;
    evidenceId: string;
  }>();
  const proof = i.evidence;
  const stale =
    draft &&
    (draft.version !== i.version ||
      draft.missionVersion !== m.version ||
      draft.evidenceId !== proof?.id);
  const available = proof && i.canReview && i.status === "OPEN";
  return (
    <div className="stack">
      <div className="row spread wrap">
        <h2>{blankets(i.quantity)}</h2>
        <Flag i={i} />
      </div>
      <small>
        Incident {i.id} · Version {i.version}
      </small>
      <section className="statement stack">
        <b>
          {i.actor} ·{" "}
          {i.command === "incidents"
            ? "Incident statement"
            : "Delivery statement"}
        </b>
        <blockquote>{i.reason}</blockquote>
        <small>Server recorded {stamp(i.at)} IST</small>
        {i.reportedAt && (
          <small>Device reported {stamp(i.reportedAt)} IST</small>
        )}
      </section>
      <dl className="facts">
        <div>
          <dt>Reported count</dt>
          <dd>{i.actualQty ?? "Not supplied"}</dd>
        </div>
        <div>
          <dt>Reported destination</dt>
          <dd>{destination(b, i.reportedNeedId)}</dd>
        </div>
        <div>
          <dt>Accepted destination</dt>
          <dd>{destination(b, i.currentNeedId)}</dd>
        </div>
        <div>
          <dt>Volunteer</dt>
          <dd>{m.volunteerName}</dd>
        </div>
        <div>
          <dt>Mission state</dt>
          <dd>{stages[m.state]}</dd>
        </div>
      </dl>
      <button className="secondary" onClick={() => go("mission/" + m.id)}>
        Mission #{short(m.id)} <ChevronRight />
      </button>
      <h3>Physical evidence</h3>
      {proof ? (
        <div>
          <strong>
            Full {proof.command === "returns" ? "return" : "receipt"} ·{" "}
            {blankets(proof.quantity)}
          </strong>
          <p>
            {proof.actor} · {stamp(proof.at)} IST
          </p>
          <small>Event {proof.id}</small>
        </div>
      ) : (
        <p className="notice warn">
          Unresolved. Only a confirmed full receipt or return can support
          closure. Partial delivery, partial return and loss stay open.
        </p>
      )}
      {i.review && (
        <section className="statement">
          <b>Resolved by {i.review.actor}</b>
          <p>{i.review.reason}</p>
          <small>
            {stamp(i.review.at)} IST · Evidence {i.review.evidenceId}
          </small>
        </section>
      )}
      {i.status === "OPEN" && !i.canReview && (
        <p>An independent coordinator must review this handoff.</p>
      )}
      {(available || draft) && (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            if (!stale && available && draft)
              void execute(
                "dispositions",
                "incidents/" + i.id + "/dispositions",
                { ...draft, reason },
              );
          }}
        >
          <label>
            Review explanation
            <textarea
              required
              maxLength={300}
              value={reason}
              onChange={(e) => {
                set(e.target.value);
                if (!draft && proof)
                  edit({
                    version: i.version,
                    missionVersion: m.version,
                    evidenceId: proof.id,
                  });
              }}
            />
          </label>
          <small>
            Explain how the evidence addresses this statement. This closes only
            this incident. Inventory, destination and custody stay unchanged.
          </small>
          {stale && (
            <p role="alert">
              This record changed. Check the evidence again. Copy any notes
              before closing.
            </p>
          )}
          {stale && available && (
            <button
              className="secondary"
              type="button"
              onClick={() =>
                edit({
                  version: i.version,
                  missionVersion: m.version,
                  evidenceId: proof.id,
                })
              }
            >
              Review latest version
            </button>
          )}
          <button
            className="primary"
            disabled={disabled || !!stale || !available || !reason.trim()}
          >
            Resolve with evidence
          </button>
        </form>
      )}
      <details>
        <summary>Mission history</summary>
        <small>Mission {m.id}</small>
        <Activity b={b} id={m.id} />
      </details>
    </div>
  );
}
