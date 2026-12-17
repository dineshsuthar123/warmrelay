import { useState, useEffect, type FormEvent } from "react";
import { Plus, Warehouse, Building2 } from "lucide-react";
import type { Board, Need, Lot, Input } from "../../packages/contracts";
import { stamp, type Execute } from "./ui";
export type Edit = "stock" | "need" | "adjust";
export function Workspace({
  b,
  inventory,
  edit,
}: {
  b: Board;
  inventory: boolean;
  edit: (k: Edit, x?: Need | Lot) => void;
}) {
  const rows = inventory ? b.lots : b.needs;
  return (
    <section className="stack">
      <div className="row spread">
        <h2>{inventory ? "Inspected blankets" : "Receiving requests"}</h2>
        <small>{rows.length} records</small>
      </div>
      {!rows.length && <p>No records yet.</p>}
      {rows.map((x) => {
        const stock = "receivedQty" in x;
        const site = b.locations.find(
          (p) => p.id === (stock ? x.collectionPointId : x.receivingSiteId),
        );
        const metrics = stock
          ? {
              Received: x.receivedQty,
              Available: x.availableQty,
              Reserved: x.reservedQty,
              "In transit": x.inTransitQty,
              Delivered: x.deliveredQty,
              "Written off": x.writtenOffQty,
            }
          : {
              Target: x.targetQty,
              Fulfilled: x.fulfilledQty,
              Committed: x.reservedQty + x.inTransitQty,
              Unmet: Math.max(0, x.openBalance),
              "Active excess": Math.min(
                x.reservedQty + x.inTransitQty,
                Math.max(0, -x.openBalance),
              ),
              "Received above target": Math.max(
                0,
                x.fulfilledQty - x.targetQty,
              ),
            };
        return (
          <article className="record stack" key={x.id}>
            <div className="row spread wrap">
              <h3 className="row">
                {stock ? <Warehouse /> : <Building2 />}
                {site?.name}
              </h3>
              <span className="badge">
                {stock ? "Inspected" : x.status + " · " + x.urgency}
              </span>
            </div>
            <p>
              Standard blankets · {stamp(x.start)} – {stamp(x.end)} IST
            </p>
            <dl>
              {Object.entries(metrics).map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            {stock ? (
              x.notes && <p>{x.notes}</p>
            ) : (
              <>
                <small>
                  Confirmed {stamp(x.confirmedAt)} · Valid until{" "}
                  {stamp(x.validUntil)}
                </small>
                <p>{x.instructions}</p>
              </>
            )}
            {b.session.role !== "public" && (!stock || x.availableQty > 0) && (
              <button
                className="secondary"
                onClick={() => edit(stock ? "adjust" : "need", x)}
              >
                {stock ? "Correct available stock" : "Amend need"}
              </button>
            )}
          </article>
        );
      })}
    </section>
  );
}
const local = (iso: string) =>
  new Date(Date.parse(iso) + 19800000).toISOString().slice(0, 16);
const utc = (str: string) => new Date(str + "+05:30").toISOString();
export function Editor({
  b,
  kind,
  item,
  execute,
}: {
  b: Board;
  kind: Edit;
  item?: Need | Lot;
  execute: Execute;
}) {
  const need = kind === "need",
    adjust = kind === "adjust",
    n = need ? (item as Need | undefined) : undefined;
  const [adding, add] = useState(false),
    [error, warn] = useState(""),
    [review, show] = useState<Input<"amend">>(),
    [picked, pick] = useState("");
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
        <p>Standard blankets · Individual items</p>
        {!item ? (
          <>
            <label>
              {need ? "Receiving site" : "Collection point"}
              <select
                name="place"
                required
                value={picked || places[0]?.id || ""}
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
            defaultValue={n?.targetQty}
          />
        </label>
        {!adjust && dates(n)}
        {need ? (
          <>
            <label>
              Valid until · IST
              <input
                name="validUntil"
                required
                type="datetime-local"
                defaultValue={local(n?.validUntil || later)}
              />
            </label>
            <label>
              Urgency
              <select name="urgency" defaultValue={n?.urgency}>
                <option>NORMAL</option>
                <option>HIGH</option>
              </select>
            </label>
            <label>
              Status
              <select name="status" defaultValue={n?.status}>
                <option>OPEN</option>
                <option>PAUSED</option>
                <option>CLOSED</option>
              </select>
            </label>
            <label>
              Instructions
              <textarea
                name="instructions"
                defaultValue={n?.instructions}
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
            <input name="reason" required maxLength={300} />
          </label>
        )}
        <button className="primary">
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
      {review && n && (
        <div className="stack">
          <h3>Review changes</h3>
          <p>
            Target {n.targetQty} → {review.targetQty} ·{" "}
            {n.reservedQty + n.inTransitQty} committed · {n.fulfilledQty}{" "}
            fulfilled
          </p>
          {(
            [
              "status",
              "urgency",
              "start",
              "end",
              "validUntil",
              "instructions",
            ] as const
          )
            .filter((k) => review[k] !== n[k])
            .map((k) => (
              <p key={k}>
                {k} · {n[k]} → {review[k]}
              </p>
            ))}
          <p>{review.reason}</p>
          <p>
            Existing commitments and receipts remain. Material changes require
            review.
          </p>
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
    </>
  );
}
