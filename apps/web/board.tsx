import {
  AlarmClock,
  ArrowRight,
  ArrowUpRight,
  Building2,
  CheckCheck,
  ChevronRight,
  ClipboardCheck,
  Clock3,
  Flag,
  Map,
  PackageOpen,
  Users,
  Truck,
  Warehouse,
  ShieldCheck,
  SunSnow,
} from "lucide-react";
import type { Board, Need } from "../../packages/contracts";
import {
  coverage,
  eligibility,
  site,
  sortedNeeds,
  totals,
  decisions,
  proposalStatus,
  contains,
  matches,
  active,
  short,
  type Task,
  type Decision,
} from "./presentation";
import {
  age,
  blankets,
  date,
  Empty,
  Match,
  MissionCard,
  StableList,
  stamp,
  time,
  ContextBoundary,
} from "./ui";
import { Schematic } from "./schematic";

const alternatives = (n: number) =>
  n + " possible " + (n === 1 ? "match" : "matches");
export type Nav = (route: string) => void;
export type ViewProps = {
  b: Board;
  all: Task[];
  go: Nav;
  term: string;
  clear: () => void;
};
export const showName = (b: Board, id: string) =>
  site(b, id)?.name || "Location unavailable";
function coverageLabel(b: Board, n: Need) {
  return (
    eligibility(b.now, n, site(b, n.receivingSiteId)) ||
    (n.openBalance > 0
      ? "Open"
      : n.openBalance < 0
        ? "Above target"
        : n.targetQty
          ? "Covered"
          : "No demand")
  );
}
function Window({ n }: { n: Need }) {
  return (
    <span>
      <Clock3 />
      {date(n.start) === date(n.end) ? time(n.start) : stamp(n.start)} –{" "}
      {stamp(n.end)}
    </span>
  );
}
export function Coverage({ b, n, go }: { b: Board; n: Need; go: Nav }) {
  const c = coverage(n),
    base = n.targetQty + c.totalExcess || 1;
  const count = b.suggestions.filter((x) => x.needId === n.id).length;
  const status = coverageLabel(b, n);
  return (
    <button className="coverage-row" onClick={() => go("need/" + n.id)}>
      <span className="row spread wrap">
        <span className="row wrap">
          <b>{showName(b, n.receivingSiteId)}</b>
          {n.urgency === "HIGH" && (
            <span className="badge amber">
              <Flag />
              High priority
            </span>
          )}
          <span className="condition">{status}</span>
        </span>
        <span className="target">
          {n.targetQty} requested <ChevronRight />
        </span>
      </span>
      <span className="bar" aria-hidden="true">
        <span style={{ width: (n.fulfilledQty / base) * 100 + "%" }} />
        <span style={{ width: (c.commitment / base) * 100 + "%" }} />
      </span>
      <span className="coverage-labels">
        <span>
          <i className="dot received" />
          {n.fulfilledQty} received
        </span>
        <span>
          <i className="dot moving" />
          {c.commitment} committed
        </span>
        <span>
          <i className="dot remaining" />
          {c.unassigned} unassigned
        </span>
      </span>
      {c.totalExcess > 0 && (
        <span className="warning">
          Above target by {c.totalExcess} · {c.activeExcess} active ·{" "}
          {c.historicalExcess} already received
        </span>
      )}
      <small className="row wrap metadata">
        <Window n={n} />
        <span>Confirmed {age(b.now, n.confirmedAt)}</span>
        <span className="linkish">
          {count} {count === 1 ? "match" : "matches"}
        </span>
      </small>
    </button>
  );
}
function Brief({ b, first, all }: { b: Board; first?: Decision; all: Task[] }) {
  const s = totals(b);
  const t = all.find((x) => x.id === first?.id);
  const unresolved = (b.incidents ?? []).filter((x) => x.status === "OPEN");
  let title = (
    <>
      {s.requested} blankets requested. <em>{s.ready} ready for collection.</em>
    </>
  );
  let line = s.requested
    ? b.suggestions.length
      ? "Each match uses shared stock. A volunteer’s claim reserves the blankets."
      : "No pickups can be claimed right now. Check stock and receiving windows."
    : "Record a receiving need and inspected stock to get started.";
  if (s.requested && s.unassigned === 0)
    line =
      "All recorded requests are covered by commitments or confirmed receipts.";
  if (first && t?.m) {
    const { m, to } = t;
    if (first.rank === 0) {
      const count = new Set([
        ...unresolved.map((x) => x.missionId),
        ...b.missions.filter((x) => x.attentionReason).map((x) => x.id),
      ]).size;
      title = (
        <>
          {unresolved.length
            ? unresolved.length +
              " open incident" +
              (unresolved.length === 1 ? "" : "s")
            : "Evidence to review"}{" "}
          <em>
            across {count} handoff{count === 1 ? "" : "s"}.
          </em>
        </>
      );
      line =
        "Check the original statements and physical evidence before deciding.";
    } else if (first.rank === 1) {
      const proposal = proposalStatus(b, t);
      title = (
        <>
          {blankets(first.qty)}{" "}
          <em>need{first.qty === 1 ? "s" : ""} a destination review.</em>
        </>
      );
      line =
        m.volunteerName +
        " collected the bundle. " +
        (proposal
          ? (proposal.problem ? proposal.problem + ". " : "") +
            to.name +
            " remains accepted."
          : m.reviewedTargetQty !== undefined &&
              m.reviewedTargetQty !== t.n.targetQty
            ? to.name +
              " changed its request from " +
              m.reviewedTargetQty +
              " to " +
              t.n.targetQty +
              "."
            : to.name + " changed its request or receiving availability.");
    } else if (first.rank === 2) {
      title = (
        <>
          {blankets(first.qty)} <em>awaiting receipt.</em>
        </>
      );
      line =
        m.volunteerName +
        " reported delivery. " +
        to.name +
        " still needs to confirm the count.";
    } else {
      title = (
        <>
          {blankets(first.qty)} reserved. <em>Check collection.</em>
        </>
      );
      line = first.title + " · " + first.description;
    }
  }
  return (
    <section
      className={"brief" + (first && first.rank < 2 ? " attention" : "")}
    >
      <div className="brief-copy">
        <div className="eyebrow">
          <SunSnow />
          Drive brief<span> / </span>
          {date(b.now)}
        </div>
        <h1>{title}</h1>
        <p>{line}</p>
      </div>
      <div className="ledger" aria-label="Whole drive blanket counts">
        {(
          [
            ["Available", s.available, PackageOpen],
            ["Reserved", s.reserved, Clock3],
            ["With volunteer", s.moving, Truck],
            ["Awaiting receipt", s.reported, ClipboardCheck],
            ["Confirmed received", s.received, CheckCheck],
          ] as const
        ).map(([label, q, Icon]) => (
          <div key={label}>
            <Icon />
            <b>{q}</b>
            <span>{label}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
function DecisionCard({ d, go }: { d: Decision; go: Nav }) {
  return (
    <button className="decision" onClick={() => go(d.route)}>
      <b>{d.title}</b>
      <span>{d.description}</span>
      {d.reasons.length > 0 && <small>{d.reasons.join(" · ")}</small>}
      <small>Next · {d.actor}</small>
      <span className="cta">
        {d.action}
        <ArrowRight />
      </span>
    </button>
  );
}
export function Dashboard({ b, all, go, term, clear }: ViewProps) {
  const pending = decisions(b, all);
  const relevant = sortedNeeds(b).filter(
    (n) =>
      contains(term, showName(b, n.receivingSiteId), n.id) ||
      all.some((t) => t.n.id === n.id && matches(term, t)),
  );
  const actual = all.filter((t) => t.m && active(t.m));
  const next = sortedNeeds(b).find((n) =>
    all.some((t) => !t.m && t.n.id === n.id),
  );
  const points = b.locations.filter(
    (p) =>
      p.kind === "COLLECTION" &&
      (contains(term, p.name) ||
        b.lots.some(
          (l) => l.collectionPointId === p.id && contains(term, l.id),
        )),
  );
  const open = (b.incidents ?? []).filter((x) => x.status === "OPEN");
  const affected = new Set(open.map((i) => i.missionId));
  const live = actual.filter((t) => matches(term, t));
  return (
    <>
      {!term && <Brief b={b} first={pending[0]} all={all} />}
      <div className="dashboard">
        <section className="surface coverage">
          <header className="box-heading">
            <div>
              <h2>
                {term ? "Matching needs" : "Receiving needs"}{" "}
                <span className="count">{relevant.length}</span>
              </h2>
              <small>
                {term
                  ? "Results for “" + term + "”"
                  : alternatives(b.suggestions.length) + " · shared stock"}
              </small>
            </div>
            <button className="text" onClick={() => go("needs")}>
              View all <ArrowUpRight />
            </button>
          </header>
          <StableList
            items={relevant}
            render={(n) => <Coverage b={b} n={n} go={go} key={n.id} />}
          />
          {!relevant.length && (
            <Empty reset={term ? clear : undefined}>
              {term
                ? "No needs match that search."
                : "Record your first receiving request to start matching."}
            </Empty>
          )}
        </section>
        <section className="surface handoffs">
          <header className="box-heading">
            <h2>
              {term ? "Matching live handoffs" : "Live handoffs"}{" "}
              <span className="count">{live.length}</span>
            </h2>
            <button className="text" onClick={() => go("handoffs")}>
              History <ArrowUpRight />
            </button>
          </header>
          {live.length ? (
            <StableList
              items={live}
              render={(t) => <MissionCard key={t.id} t={t} go={go} />}
            />
          ) : (
            <div className="quiet">
              <Users />
              {term
                ? "No live handoffs match that search."
                : "Handoffs appear here when a volunteer claims a pickup."}
            </div>
          )}
        </section>
        {!term && (
          <section
            className={"surface priorities " + (pending.length ? "urgent" : "")}
          >
            <header className="box-heading">
              <h2>
                <AlarmClock />{" "}
                {pending.length ? "Needs attention" : "Next decision"}
              </h2>
              {!!pending.length && (
                <span className="count">{pending.length}</span>
              )}
            </header>
            {open.length > 0 && (
              <button
                className="text overview-count"
                onClick={() => go("exceptions")}
              >
                {open.length} open ·{" "}
                {blankets(
                  all
                    .filter((t) => affected.has(t.id))
                    .reduce((a, t) => a + t.q, 0),
                )}{" "}
                referenced <ChevronRight />
              </button>
            )}
            {pending.length ? (
              <StableList
                items={pending}
                render={(d) => <DecisionCard d={d} go={go} key={d.id} />}
              />
            ) : next ? (
              <button
                className="decision"
                onClick={() => go("need/" + next.id)}
              >
                <div className="row wrap">
                  <b>{showName(b, next.receivingSiteId)}</b>
                  {next.urgency === "HIGH" && (
                    <span className="badge amber">
                      <Flag />
                      High priority
                    </span>
                  )}
                </div>
                <span>
                  {blankets(next.openBalance)} still unassigned. Review{" "}
                  {alternatives(
                    b.suggestions.filter((x) => x.needId === next.id).length,
                  )}{" "}
                  for this site.
                </span>
                <span className="cta">
                  Review matches <ArrowRight />
                </span>
              </button>
            ) : (
              <div className="quiet">
                <ShieldCheck />
                No handoffs need review. Check open windows and ready stock for
                further matches.
              </div>
            )}
          </section>
        )}
        <section className="surface points">
          <header className="box-heading">
            <h2>Collection points</h2>
            <button
              className="text"
              aria-label="Open collection point schematic"
              onClick={() => go("map")}
            >
              <Map /> Schematic
            </button>
          </header>
          {points.map((p) => {
            const lots = b.lots.filter((l) => l.collectionPointId === p.id);
            return (
              <button
                key={p.id}
                className="point row"
                onClick={() => go("location/" + p.id)}
              >
                <i>
                  <Warehouse />
                </i>
                <span>
                  {p.name}
                  <small>
                    {lots.length} inspected {lots.length === 1 ? "lot" : "lots"}
                  </small>
                </span>
                <span className="ml-auto">
                  {lots.reduce((a, l) => a + l.availableQty, 0)}
                  <small>available</small>
                </span>
              </button>
            );
          })}
          {!points.length && (
            <Empty>
              {term
                ? "No collection points match this search."
                : "No collection points yet."}
            </Empty>
          )}
        </section>
      </div>
    </>
  );
}
export function NeedDetail({
  b,
  n,
  all,
  go,
  choose,
  edit,
}: {
  b: Board;
  n: Need;
  all: Task[];
  go: Nav;
  choose: (t: Task) => void;
  edit: (n: Need) => void;
}) {
  const rows = all.filter((t) => t.n.id === n.id);
  const live = rows.filter((x) => x.m && active(x.m));
  const possible = rows.filter((x) => !x.m);
  const c = coverage(n);
  return (
    <div className="stack">
      <div className="row spread wrap">
        <h2>{showName(b, n.receivingSiteId)}</h2>
        <span className="badge">
          {coverageLabel(b, n)} ·{" "}
          {n.urgency === "HIGH" ? "High priority" : "Standard"}
        </span>
      </div>
      <p>
        {blankets(n.targetQty)} requested · {n.fulfilledQty} received ·{" "}
        {c.commitment} committed · {c.unassigned} unassigned
      </p>
      {c.totalExcess > 0 && (
        <p className="notice warn">
          Above target by {c.totalExcess} · {c.activeExcess} active ·{" "}
          {c.historicalExcess} already received
        </p>
      )}
      <p>
        {stamp(n.start)} – {stamp(n.end)} IST
        <br />
        Confirmed {age(b.now, n.confirmedAt)} · Valid until{" "}
        {stamp(n.validUntil)}
      </p>
      {n.instructions && <p>{n.instructions}</p>}
      {["coordinator", "receiving"].includes(b.session.role) && (
        <button className="secondary" onClick={() => edit(n)}>
          Amend need
        </button>
      )}
      <h3>Live handoffs · {live.length}</h3>
      {live.map((t) => (
        <MissionCard key={t.id} t={t} go={go} />
      ))}
      {b.session.role !== "receiving" && (
        <>
          <h3>Possible matches · {possible.length}</h3>
          <p>
            {possible.length
              ? "These options share stock. Only a volunteer’s claim reserves blankets."
              : "No matching stock is available for this request right now."}
          </p>
          {possible.map((t) => (
            <Match key={t.id} t={t} choose={choose} />
          ))}
        </>
      )}
    </div>
  );
}
export function Locations({ b, go }: Pick<ViewProps, "b" | "go">) {
  return (
    <section className="surface">
      <header className="box-heading">
        <h1>Schematic</h1>
        <small>Lines show active assignments only.</small>
      </header>
      <ContextBoundary>
        <Schematic b={b} choose={(id) => go("location/" + id)} />
      </ContextBoundary>
      <div className="location-list">
        {b.locations.map((p) => (
          <button
            key={p.id}
            className="point row"
            onClick={() => go("location/" + p.id)}
          >
            {p.kind === "COLLECTION" ? <Warehouse /> : <Building2 />}
            {p.name}
            <ChevronRight className="ml-auto" />
          </button>
        ))}
      </div>
    </section>
  );
}
export function LocationDetail({
  b,
  go,
  all,
  id,
}: Pick<ViewProps, "b" | "go" | "all"> & { id: string }) {
  const p = site(b, id);
  if (!p) return <Empty>Location unavailable to this account.</Empty>;
  const relevant = all.filter((t) => t.to.id === id || t.from.id === id);
  return (
    <div className="stack">
      <h2>{p.name}</h2>
      <p>
        {stamp(p.start)} – {stamp(p.end)} IST
      </p>
      <p>{p.instructions}</p>
      {b.lots
        .filter((l) => l.collectionPointId === id)
        .map((l) => (
          <p key={l.id}>
            Lot {short(l.id)} · {l.availableQty} available · {l.reservedQty}{" "}
            reserved · {l.inTransitQty} in transit
          </p>
        ))}
      <h3>Related needs</h3>
      {b.needs
        .filter(
          (n) =>
            n.receivingSiteId === id || relevant.some((t) => t.n.id === n.id),
        )
        .map((n) => (
          <Coverage key={n.id} n={n} go={go} b={b} />
        ))}
      <h3>Handoffs · {relevant.filter((t) => t.m).length}</h3>
      {relevant
        .filter((t) => t.m)
        .map((t) => (
          <MissionCard key={t.id} go={go} t={t} />
        ))}
    </div>
  );
}
