import {
  WorkingCloth,
  Coverage,
  needCondition,
  CustodyStrand,
  LotFold,
  RequestFacts,
} from "./cloth";
import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  ChevronRight,
  Warehouse,
} from "lucide-react";
import type { Board, Need } from "../../packages/contracts";
import {
  coverage,
  site,
  sortedNeeds,
  decisions,
  matches,
  active,
  type Task,
  type Decision,
} from "./presentation";
import { Activity, blankets, Empty, Match, StableList, stamp } from "./ui";
import { useState } from "react";
import { login } from "./data";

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
      <b>
        {d.title} · #{d.id.slice(0, 7).toUpperCase()}
      </b>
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
export function Register(
  props: ViewProps & {
    choose: (t: Task) => void;
    create: () => void;
    online: boolean;
  },
) {
  const { b, all, go, term, online } = props;
  const preview = b.session.role === "public";
  const [filter, search] = useState("");
  const query = term || filter;
  const pending = decisions(b, all);
  const actual = all.filter((t) => t.m && active(t.m));
  const open = (b.incidents ?? []).filter((x) => x.status === "OPEN");
  const affected = new Set(open.map((i) => i.missionId));
  const live = actual.filter((t) => matches(query, t));
  const count = b.missions.filter(active).length;
  return (
    <>
      <WorkingCloth {...props} />
      <div className="register-pages">
        {open.length > 0 && b.session.role === "coordinator" && (
          <button className="text" onClick={() => go("exceptions")}>
            {open.length} open ·{" "}
            {blankets(
              all
                .filter((t) => affected.has(t.id))
                .reduce((sum, t) => sum + t.q, 0),
            )}{" "}
            referenced <ChevronRight />
          </button>
        )}
        {!term && pending.length > 0 && b.session.role === "coordinator" && (
          <section className="decisions">
            <h2>Needs attention</h2>
            <StableList
              items={pending}
              render={(d) => <DecisionCard key={d.id} d={d} go={go} />}
            />
          </section>
        )}
        {(!preview || count > 0) && (
          <section className="strand-book">
            <header className="row spread wrap">
              <h2>
                {online ? "Live handoffs" : "Handoffs at last sync"}{" "}
                <span>
                  {query ? live.length + " of " : ""}
                  {count}
                </span>
              </h2>
              <div className="row wrap">
                {preview && (
                  <input
                    type="search"
                    aria-label="Filter handoffs"
                    placeholder="Filter handoffs"
                    value={filter}
                    onChange={(e) => search(e.target.value)}
                  />
                )}
                <button className="text" onClick={() => go("handoffs")}>
                  History <ArrowUpRight />
                </button>
                {!preview && (
                  <button className="text" onClick={() => go("activity")}>
                    Activity <ArrowUpRight />
                  </button>
                )}
              </div>
            </header>
            {live.length ? (
              <StableList
                items={live}
                render={(t) => <CustodyStrand key={t.id} t={t} b={b} go={go} />}
              />
            ) : count && query ? (
              <Empty
                reset={() => {
                  props.clear();
                  search("");
                }}
              >
                No handoffs match your search.
              </Empty>
            ) : count ? (
              <p>Handoff details are unavailable.</p>
            ) : (
              <p>A strand starts here when a volunteer claims blankets.</p>
            )}
          </section>
        )}
      </div>
      {preview && (
        <>
          <HandoffStory live={count > 0} />
          <Activity b={b} excerpt={go} />
          <ClothEnd b={b} all={all} go={go} online={online} />
        </>
      )}
    </>
  );
}

// Instructional controls are local. They cannot observe or confirm a receipt.
const stitches = [
  [
    "Claim",
    "A volunteer reserves the full bundle. The blankets stay at the collection point.",
    "M20 6H33L54 25 36 43 15 23V11Q15 6 20 6Z",
    "M26 15a3 3 0 1 1-6 0 3 3 0 0 1 6 0 M23 15Q17 2 10 5T12 19 M32 17L43 27 M28 22L35 29",
  ],
  [
    "Pickup",
    "The volunteer confirms collection online and takes responsibility for the whole bundle.",
    "M11 12Q32 4 53 12V33Q32 41 11 33Z",
    "M27 8V37 M37 8V37 M12 22H27M37 22H53",
  ],
  [
    "Report",
    "The volunteer reports delivery. The stitch stays open until receiving staff check the count.",
    "M50 16C44 -3 12 1 12 23S44 48 50 29",
    "M27 16V29 M36 16V29",
  ],
  [
    "Receipt",
    "Receiving staff count the blankets and independently confirm receipt. Only then does the stitch close.",
    "M32 4C59 4 59 41 32 41S5 4 32 4Z",
    "M21 22L29 30 43 15",
  ],
] as const;

function HandoffStory({ live }: { live: boolean }) {
  const [step, select] = useState(0);
  const [expanded, expand] = useState(false);
  return (
    <details
      className="story-disclosure"
      open={!live || expanded}
      onToggle={(e) => live && expand(e.currentTarget.open)}
    >
      <summary hidden={!live}>How a handoff works · Illustration</summary>
      <section
        className="handoff-story"
        aria-label="Handoff illustration"
        onFocus={() => expand(true)}
      >
        <div>
          <header>
            <span className="cloth-label">
              How a handoff works · Illustration
            </span>
            <h2>
              What closes <em>the stitch</em>
            </h2>
          </header>
          <div className="stitch-sampler">
            {stitches.map(([label, , icon, detail], i) => (
              <button
                key={label}
                aria-pressed={step === i}
                data-woven={i <= step}
                onClick={() => select(i)}
              >
                <svg aria-hidden="true" viewBox="0 0 64 46">
                  <path d={icon} />
                  <path d={detail} fill="none" />
                </svg>
                <span>{label}</span>
              </button>
            ))}
          </div>
          <div className="stitch-copy" aria-live="polite" aria-atomic="true">
            {stitches.map(([label, copy], i) => (
              <p key={label} aria-hidden={step !== i}>
                {copy}
              </p>
            ))}
          </div>
        </div>
      </section>
    </details>
  );
}

function ClothEnd({
  b,
  all,
  go,
  online,
}: Pick<ViewProps, "b" | "all" | "go"> & { online: boolean }) {
  const eligible = new Set(all.filter((t) => !t.m).map((t) => t.n.id));
  const needs = sortedNeeds(b);
  const first =
    needs.find((n) => eligible.has(n.id)) ??
    needs.find((n) => n.openBalance > 0) ??
    needs[0];
  const name = first && site(b, first.receivingSiteId)?.name;
  return (
    <footer className="cloth-end">
      <div>
        <span className="cloth-label">
          Delhi winter drive · Fictional preview
        </span>
        {first ? (
          <button onClick={() => go("need/" + first.id)}>
            Inspect request {name && "at " + name} <ArrowRight />
          </button>
        ) : online ? (
          <button onClick={login}>
            Sign in to the drive <ArrowRight />
          </button>
        ) : (
          <button onClick={() => go("inventory")}>
            View stock at last sync <ArrowRight />
          </button>
        )}
      </div>
    </footer>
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
          {needCondition(b, n)} ·{" "}
          {n.urgency === "HIGH" ? "High priority" : "Standard"}
        </span>
      </div>
      <div className="request-proof">
        <strong>{blankets(c.unassigned)} unassigned</strong>
        <RequestFacts b={b} n={n} />
        <small>Valid until {stamp(n.validUntil)} IST</small>
      </div>
      {n.instructions && <p>{n.instructions}</p>}
      {["coordinator", "receiving"].includes(b.session.role) && (
        <button className="secondary" onClick={() => edit(n)}>
          Amend need
        </button>
      )}
      <h3>Live handoffs · {live.length}</h3>
      {live.map((t) => (
        <CustodyStrand key={t.id} t={t} b={b} go={go} />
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
          <LotFold key={l.id} b={b} l={l} go={go} />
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
          <CustodyStrand key={t.id} go={go} t={t} b={b} />
        ))}
    </div>
  );
}
