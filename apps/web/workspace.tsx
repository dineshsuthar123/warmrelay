import { useState, useEffect, type FormEvent } from "react";
import {
  Plus,
  Warehouse,
  Building2,
  ArrowRight,
  TriangleAlert,
} from "lucide-react";
import type { Board, Need, Lot, Input } from "../../packages/contracts";
import { stamp, type Execute, Empty, blankets, Status } from "./ui";
import {
  active,
  site,
  short,
  contains,
  eligibility,
  coverage,
  tasks,
  matches,
} from "./presentation";
import { canSend } from "../../packages/domain";
export type Edit = "stock" | "need" | "adjust";
export function Workspace({
  b,
  inventory,
  edit,
  term,
  clear,
  go,
}: {
  b: Board;
  inventory: boolean;
  edit: (k: Edit, x?: Need | Lot) => void;
  term: string;
  clear: () => void;
  go: (to: string) => void;
}) {
  const all = tasks(b);
  const groups = b.locations
    .map((p) => ({
      p,
      items: (inventory ? b.lots : b.needs).filter(
        (x) =>
          ("receivedQty" in x ? x.collectionPointId : x.receivingSiteId) ===
            p.id &&
          (contains(term, p.name, x.id) ||
            all.some(
              (t) =>
                ("receivedQty" in x ? t.l.id : t.n.id) === x.id &&
                matches(term, t),
            )),
      ),
    }))
    .filter((g) => g.items.length);
  return (
    <section className="stack">
      <h1>{inventory ? "Inspected inventory" : "Receiving needs"}</h1>
      <p>
        {inventory
          ? "Standard blankets by collection point. In transit includes delivery reports awaiting receipt."
          : "Requests by receiving site. Committed counts include reservations and collected blankets."}
      </p>
      {!groups.length && (
        <Empty reset={term ? clear : undefined}>
          {term
            ? "No records match your search."
            : "There are no records here yet."}
        </Empty>
      )}
      {groups.map(({ p, items }) => (
        <section key={p.id} className="location-group surface">
          <h2 className="row">
            {inventory ? <Warehouse /> : <Building2 />}
            {p.name}
          </h2>
          {items.map((x) => {
            const stock = "receivedQty" in x;
            const metrics = stock
              ? {
                  Inspected: x.receivedQty,
                  Available: x.availableQty,
                  Reserved: x.reservedQty,
                  "In transit": x.inTransitQty,
                  Delivered: x.deliveredQty,
                  "Written off": x.writtenOffQty,
                }
              : {
                  Requested: x.targetQty,
                  Received: x.fulfilledQty,
                  Committed: coverage(x).commitment,
                  Unassigned: coverage(x).unassigned,
                  "Active excess": coverage(x).activeExcess,
                  "Past excess": coverage(x).historicalExcess,
                };
            return (
              <article key={x.id} className="record">
                <div className="row spread wrap">
                  <strong>
                    {stock ? "Lot" : "Request"} #{short(x.id)}
                  </strong>
                  <span className="badge">
                    {stock
                      ? canSend(Date.parse(b.now), x, p) && x.availableQty
                        ? "Ready for collection"
                        : "Unavailable for collection"
                      : (eligibility(b.now, x, p) ||
                          (x.openBalance > 0
                            ? "Open"
                            : x.openBalance < 0
                              ? "Above target"
                              : x.targetQty
                                ? "Covered"
                                : "No demand")) +
                        " · " +
                        (x.urgency === "HIGH" ? "High priority" : "Standard")}
                  </span>
                </div>
                <dl>
                  {Object.entries(metrics).map(([k, v]) => (
                    <div key={k}>
                      <dt>{k}</dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
                </dl>
                <small>
                  {stamp(x.start)} – {stamp(x.end)} IST
                </small>
                {stock ? (
                  x.notes && <p>{x.notes}</p>
                ) : (
                  <>
                    <small>
                      Confirmed {stamp(x.confirmedAt)} · Valid to{" "}
                      {stamp(x.validUntil)}
                    </small>
                    {x.instructions && <p>{x.instructions}</p>}
                  </>
                )}
                <div className="row spread wrap">
                  {b.session.role !== "public" &&
                    (!stock || x.availableQty > 0) && (
                      <button
                        className="secondary"
                        onClick={() => edit(stock ? "adjust" : "need", x)}
                      >
                        {stock ? "Correct available stock" : "Amend need"}
                      </button>
                    )}
                  <button
                    className="text"
                    onClick={() =>
                      go(stock ? "location/" + p.id : "need/" + x.id)
                    }
                  >
                    {stock ? "Location" : "Handoffs"}
                    <ArrowRight />
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      ))}
    </section>
  );
}
const fields = {
  targetQty: "Requested blankets",
  status: "Receiving status",
  urgency: "Priority",
  start: "Receiving opens",
  end: "Receiving closes",
  validUntil: "Request confirmation valid until",
  instructions: "Receiving instructions",
};
type Key = keyof typeof fields;
function differences(n: Need, v: Input<"amend"> | Need) {
  const changed = (Object.keys(fields) as Key[]).filter((k) => v[k] !== n[k]);
  const format = (k: Key, x: string | number) =>
    ["start", "end", "validUntil"].includes(k)
      ? stamp(String(x)) + " IST"
      : ["status", "urgency"].includes(k)
        ? String(x).slice(0, 1) + String(x).slice(1).toLowerCase()
        : String(x) || "None";
  return changed.length ? (
    <dl className="changes">
      {changed.map((k) => (
        <div key={k}>
          <dt>{fields[k]}</dt>
          <dd>
            {format(k, n[k])} → <b>{format(k, v[k])}</b>
          </dd>
        </div>
      ))}
    </dl>
  ) : null;
}
function Impact({ b, n, v }: { b: Board; n: Need; v: Input<"amend"> }) {
  const missions = b.missions.filter(
    (m) => active(m) && m.currentNeedId === n.id,
  );
  return (
    <div className="stack">
      <h3>{site(b, n.receivingSiteId)?.name} · Review changes</h3>
      {differences(n, v) ?? (
        <p>No request fields changed. This will reconfirm the request.</p>
      )}
      <p>
        <b>Reason</b> · {v.reason}
      </p>
      {missions.length ? (
        <section className="notice warn stack">
          <b>
            <TriangleAlert /> Affects {missions.length} active handoff
            {missions.length === 1 ? "" : "s"}
          </b>
          {missions.map((m) => (
            <div key={m.id}>
              <div className="row spread wrap">
                <strong>
                  {blankets(m.quantity)} · {m.volunteerName}
                </strong>
                <Status m={m} />
              </div>
              <p>
                {m.state === "RESERVED"
                  ? "The reservation stays in place. Check the request before pickup."
                  : m.state === "IN_TRANSIT"
                    ? "Saving preserves custody. Review the destination next."
                    : "Delivery was reported. Check the full physical count before confirming."}
              </p>
            </div>
          ))}
        </section>
      ) : (
        <p>No active handoffs for this request.</p>
      )}
      <small>
        {n.fulfilledQty} already received. Existing receipts stay recorded.
      </small>
    </div>
  );
}
const local = (iso: string) =>
  new Date(Date.parse(iso) + 19800000).toISOString().slice(0, 16);
const utc = (str: string) => new Date(str + "+05:30").toISOString();
export function Editor({
  b,
  kind,
  item: initial,
  execute,
}: {
  b: Board;
  kind: Edit;
  item?: Need | Lot;
  execute: Execute;
}) {
  const [item, update] = useState(initial);
  const original = kind === "need" ? (initial as Need | undefined) : undefined;
  const latest = (kind === "adjust" ? b.lots : b.needs).find(
    (x) => x.id === item?.id,
  );
  const outdated = !!item && item.version !== latest?.version;
  const need = kind === "need",
    adjust = kind === "adjust",
    n = need ? (item as Need | undefined) : undefined;
  const [adding, add] = useState(false),
    [error, warn] = useState(""),
    [review, show] = useState<Input<"amend">>(),
    [picked, pick] = useState(
      () =>
        b.locations.find((x) => x.kind === (need ? "RECEIVING" : "COLLECTION"))
          ?.id ?? "",
    );
  const places = b.locations.filter(
    (x) => x.kind === (need ? "RECEIVING" : "COLLECTION"),
  );
  const [newPlace, created] = useState("");
  useEffect(() => {
    if (!newPlace) return;
    const row = places
      .filter((x) => x.name === newPlace)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    if (row) {
      pick(row.id);
      created("");
    }
  }, [newPlace, places]);
  const [now] = useState(b.now);
  const later = new Date(Date.parse(now) + 12 * 3600000).toISOString();
  function dates(x?: Need) {
    return (
      <>
        <label>
          Opens · IST
          <input
            name="start"
            type="datetime-local"
            required
            defaultValue={local(x?.start || now)}
          />
        </label>
        <label>
          Closes · IST
          <input
            name="end"
            aria-invalid={error.startsWith("Closing")}
            aria-describedby={
              error.startsWith("Closing") ? "form-error" : undefined
            }
            type="datetime-local"
            required
            defaultValue={local(x?.end || later)}
          />
        </label>
      </>
    );
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (outdated) return;
    warn("");
    const data = new FormData(e.currentTarget),
      get = (key: string) => String(data.get(key) || "").trim();
    const reason = get("reason"),
      qty = Number(get("qty"));
    if (adjust && item)
      return execute("adjustments", "lots/" + item.id + "/adjustments", {
        version: item.version,
        writeOffQty: qty,
        reason,
      });
    const start = utc(get("start")),
      end = utc(get("end")),
      instructions = get("instructions");
    if (end <= start) return warn("Closing time must be after opening.");
    if (adding) {
      if (
        await execute("locations", "locations", {
          name: get("name"),
          instructions,
          kind: need ? "RECEIVING" : "COLLECTION",
          start,
          end,
        })
      ) {
        created(get("name"));
        add(false);
      }
      return;
    }
    if (need) {
      const validUntil = utc(get("validUntil"));
      if (validUntil <= start)
        return warn("Validity must extend past opening.");
      const fields = {
        start: n && local(n.start) === get("start") ? n.start : start,
        end: n && local(n.end) === get("end") ? n.end : end,
        validUntil:
          n && local(n.validUntil) === get("validUntil")
            ? n.validUntil
            : validUntil,
        instructions,
        targetQty: qty,
        status: get("status") as Need["status"],
        urgency: get("urgency") as Need["urgency"],
      };
      if (n) show({ ...fields, reason, version: n.version });
      else
        await execute("needs", "needs", {
          ...fields,
          receivingSiteId: get("place"),
        });
    } else
      await execute("lots", "lots", {
        collectionPointId: get("place"),
        receivedQty: qty,
        notes: get("notes"),
        accepted: true,
        start,
        end,
      });
  }
  return (
    <>
      {adding && (
        <form
          onSubmit={submit}
          className="stack"
          aria-describedby={error ? "form-error" : undefined}
        >
          <h3>Add {need ? "receiving site" : "collection point"}</h3>
          <label>
            Name
            <input name="name" required maxLength={80} />
          </label>
          {dates()}
          <label>
            Instructions
            <textarea maxLength={500} name="instructions" />
          </label>
          <button className="primary">Save location</button>
          <button type="button" onClick={() => add(false)}>
            Back
          </button>
        </form>
      )}
      <form
        className="stack"
        aria-describedby={error ? "form-error" : undefined}
        hidden={adding || !!review}
        onSubmit={submit}
      >
        <small>Standard blankets · * Required</small>
        {!item ? (
          <>
            <label>
              {need ? "Receiving site" : "Collection point"}
              <select
                name="place"
                required
                value={picked}
                onChange={(e) => pick(e.target.value)}
              >
                {places.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
            {b.session.role === "coordinator" && (
              <button className="text" type="button" onClick={() => add(true)}>
                <Plus />
                Add {need ? "receiving site" : "collection point"}
              </button>
            )}
          </>
        ) : (
          <h3>
            {
              places.find(
                (x) =>
                  x.id ===
                  (n ? n.receivingSiteId : (item as Lot).collectionPointId),
              )?.name
            }
          </h3>
        )}
        <label>
          {adjust
            ? "Write off from available"
            : need
              ? "Target quantity"
              : "Inspected quantity"}
          <input
            type="number"
            min={need ? 0 : 1}
            max={adjust ? (item as Lot).availableQty : 10000}
            name="qty"
            required
            defaultValue={original?.targetQty}
          />
        </label>
        {!adjust && dates(original)}
        {need ? (
          <>
            <label>
              Valid until · IST
              <input
                name="validUntil"
                aria-invalid={error.startsWith("Validity")}
                aria-describedby={
                  error.startsWith("Validity") ? "form-error" : undefined
                }
                required
                type="datetime-local"
                defaultValue={local(original?.validUntil || later)}
              />
            </label>
            <label>
              Urgency
              <select name="urgency" defaultValue={original?.urgency}>
                <option>NORMAL</option>
                <option>HIGH</option>
              </select>
            </label>
            <label>
              Status
              <select name="status" defaultValue={original?.status}>
                <option>OPEN</option>
                <option>PAUSED</option>
                <option>CLOSED</option>
              </select>
            </label>
            <label>
              Instructions
              <textarea
                name="instructions"
                defaultValue={original?.instructions}
                maxLength={500}
              />
            </label>
          </>
        ) : (
          !adjust && (
            <>
              <label>
                Internal notes
                <textarea name="notes" maxLength={500} />
              </label>
              <label className="row">
                <input type="checkbox" required />
                Inspected and accepted in good condition
              </label>
            </>
          )
        )}
        {item && (
          <label>
            Reason
            <textarea name="reason" required maxLength={300} />
          </label>
        )}
        <button className="primary" disabled={outdated}>
          {n
            ? "Review changes"
            : need
              ? "Confirm need"
              : adjust
                ? "Write off available stock"
                : "Save stock"}
        </button>
      </form>
      {error && (
        <p id="form-error" role="alert" className="warning">
          {error}
        </p>
      )}

      {review && n && !outdated && (
        <div className="stack">
          <Impact b={b} n={n} v={review} />
          <button
            className="primary"
            onClick={() => execute("amend", "needs/" + n.id, review)}
          >
            Confirm changes
          </button>
          <button className="text" onClick={() => show(undefined)}>
            Back to edit
          </button>
        </div>
      )}
      {outdated && item && (
        <div className="notice warn stack" role="alert">
          <strong>This record changed while editing.</strong>
          {n && latest && "targetQty" in latest ? (
            (differences(n, latest) ?? (
              <p>
                Current commitments · {coverage(latest).commitment} blankets
              </p>
            ))
          ) : latest && "receivedQty" in latest ? (
            <p>
              Available quantity · {(item as Lot).availableQty} →{" "}
              {latest.availableQty}
            </p>
          ) : (
            <p>This item is no longer available.</p>
          )}
          <p>
            Your draft is kept. Review each value before replacing newer
            information.
          </p>
          {latest && (
            <button
              className="secondary"
              onClick={() => {
                update(latest);
                show(undefined);
              }}
            >
              Review latest version
            </button>
          )}
        </div>
      )}
    </>
  );
}
