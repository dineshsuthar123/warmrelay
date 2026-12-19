import {WorkingCloth,Coverage,needCondition} from "./cloth";
import {
  AlarmClock,
  ArrowRight,
  ArrowUpRight,
  Building2,
  ChevronRight,
  Map,
  Users,
  Warehouse,
} from "lucide-react";
import type { Board, Need } from "../../packages/contracts";
import {
  coverage,
  site,
  decisions,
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
  Empty,
  Match,
  MissionCard,
  StableList,
  stamp,
} from "./ui";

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
export function Register(props:ViewProps & {choose:(t:Task)=>void;create:()=>void}) {
  const {b,all,go,term,clear}=props;
  const pending = decisions(b, all);
  const actual = all.filter((t) => t.m && active(t.m));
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
      <WorkingCloth {...props}/>
      <div className="register-pages">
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
        {!term && pending.length>0 && b.session.role==='coordinator' && (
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
              <StableList
                items={pending}
                render={(d) => <DecisionCard d={d} go={go} key={d.id} />}
              />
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
          {needCondition(b,n)} ·{" "}
          {n.urgency === "HIGH" ? "High priority" : "Standard"}
        </span>
      </div>
      <p className="quantity">
        <b>{blankets(n.targetQty)}</b> requested · {n.fulfilledQty} received ·{" "}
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
        <small>All collection and receiving places · Fictional drive</small>
      </header>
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
  record,
}: Pick<ViewProps, "b" | "go" | "all"> & { id: string; record: () => void }) {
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
      {p.kind === "COLLECTION" && b.session.role === "coordinator" && (
        <button className="primary" onClick={record}>
          Record stock
        </button>
      )}
      {b.lots
        .filter((l) => l.collectionPointId === id)
        .map((l) => (
          <button
            className="point row"
            key={l.id}
            onClick={() => go("lot/" + l.id)}
          >
            Lot {short(l.id)} · {l.availableQty} available · {l.reservedQty}{" "}
            reserved · {l.inTransitQty} in transit <ChevronRight />
          </button>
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
