import { Component, useEffect, useRef, type ReactNode } from "react";
import {
  X,
  Clock3,
  MapPin,
  Warehouse,
  Building2,
  AlertTriangle,
  ChevronsUp,
} from "lucide-react";
import type {
  Board,
  Lot,
  Need,
  Mission,
  Location,
  Command,
  Input,
} from "../../packages/contracts";
export type Execute = <K extends Command>(
  command: K,
  path: string,
  body: Input<K>,
) => Promise<boolean>;
export type Task = {
  id: string;
  l: Lot;
  n: Need;
  from: Location;
  to: Location;
  q: number;
  m?: Mission;
};
export const stages = {
  RESERVED: "Reserved",
  IN_TRANSIT: "With volunteer",
  DELIVERY_REPORTED: "Reported delivered",
  DELIVERED: "Receipt confirmed",
  EXPIRED: "Expired",
  RETURNED: "Returned",
  CANCELLED: "Cancelled",
};
export function active(m: Mission) {
  return ["RESERVED", "IN_TRANSIT", "DELIVERY_REPORTED"].includes(m.state);
}
export function tasks(b: Board) {
  function pair(lotId: string, needId: string, q: number, m?: Mission): Task {
    const l = b.lots.find((x) => x.id === lotId)!,
      n = b.needs.find((x) => x.id === needId)!;
    return {
      id: m?.id ?? lotId + "/" + needId,
      l,
      n,
      from: b.locations.find((x) => x.id === l.collectionPointId)!,
      to: b.locations.find((x) => x.id === n.receivingSiteId)!,
      q,
      m,
    };
  }
  return [
    ...b.missions.map((x) => pair(x.lotId, x.currentNeedId, x.quantity, x)),
    ...b.suggestions.map((x) => pair(x.lotId, x.needId, x.quantity)),
  ].filter((t) => t.from && t.to);
}
export const fmt = (iso: string, options: Intl.DateTimeFormatOptions = {}) =>
  new Date(iso).toLocaleString("en-GB", {
    timeZone: "Asia/Kolkata",
    ...options,
  });
export const time = (iso: string) =>
  fmt(iso, { hour: "2-digit", minute: "2-digit" });
export const date = (iso: string) =>
  fmt(iso, { day: "numeric", month: "short" });
export const stamp = (iso: string) => date(iso) + " · " + time(iso);
export const remaining = (now: string, then: string) =>
  Math.max(0, Math.ceil((Date.parse(then) - Date.parse(now)) / 60000));
export const age = (now: string, then: string) => {
  const mins = remaining(then, now) - 1;
  return mins < 1
    ? "just now"
    : mins < 60
      ? mins + "m ago"
      : mins < 1440
        ? Math.floor(mins / 60) + "h ago"
        : date(then);
};
export const blankets = (n: number) => n + " blanket" + (n === 1 ? "" : "s");
export const stale = ({ m, n }: Task) =>
  m &&
  active(m) &&
  m.acknowledgedRequirementsRevision !== n.requirementsRevision;
export function attention(t: Task, now: string) {
  const { m } = t;
  if (!m) return "";
  if (m.attentionReason) return m.attentionReason;
  if (m.state === "RESERVED" && m.reservationExpiresAt <= now)
    return "Collect-by time passed. Waiting for release.";
  if (stale(t)) return "Request changed · Review destination";
  if (m.proposal)
    return m.proposal.expiresAt <= now
      ? "Proposal expired"
      : "Destination proposed";
  if (active(m) && t.n.end <= now) return "Receiving window closed";
  return "";
}
export function Panel({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!,
      prev = document.activeElement as HTMLElement;
    dialog.showModal();
    return () => {
      dialog.close();
      prev?.focus();
    };
  }, []);
  return (
    <dialog
      aria-labelledby="panelTitle"
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <article>
        <header className="row spread">
          <h2 id="panelTitle">{title}</h2>
          <button className="icon" aria-label="Close panel" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </article>
    </dialog>
  );
}
export function Activity({ b, id }: { b: Board; id?: string }) {
  const list = b.activity.filter((x) => !id || id === x.missionId);
  return (
    <ol className="activity">
      {list.length === 0 ? (
        <li>Handoffs and changes will appear here.</li>
      ) : (
        list.map((x) => (
          <li key={x.id}>
            <b>
              {x.actor} {x.message}
            </b>
            {x.reason && <p>{x.reason}</p>}
            <small>{stamp(x.at)} IST</small>
          </li>
        ))
      )}
    </ol>
  );
}
export function Card({
  t,
  selected,
  now,
  click,
}: {
  t: Task;
  selected: boolean;
  now: string;
  click: () => void;
}) {
  const { m, from, to, q, n } = t,
    warning = attention(t, now);
  return (
    <button
      className={"task " + (selected ? "selected" : "")}
      onClick={click}
      aria-pressed={selected}
    >
      <span className="row spread">
        <strong>{blankets(q)}</strong>
        {m ? (
          <span className="badge green">
            {m.attentionReason && active(m)
              ? "Custody awaiting reconciliation"
              : stages[m.state]}
          </span>
        ) : n.urgency === "HIGH" ? (
          <span className="badge amber">
            <ChevronsUp />
            High priority
          </span>
        ) : (
          <span className="badge">Standard</span>
        )}
      </span>
      <span className="route">
        <span>
          <Warehouse />
          {from.name}
        </span>
        <span>
          <MapPin />
          {to.name}
        </span>
      </span>
      {warning ? (
        <span className="warning">
          <AlertTriangle />
          {warning}
        </span>
      ) : (
        <small className="row">
          <Clock3 />
          {m
            ? "Updated " + stamp(m.updatedAt)
            : "Until " + time(n.end) + " · " + date(n.end)}
          {!m && (
            <span className="ml-auto">Confirmed {age(now, n.confirmedAt)}</span>
          )}
        </small>
      )}
    </button>
  );
}
export class ContextBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <p role="status">
        Schematic unavailable. Select a task to review the handoff.
      </p>
    ) : (
      this.props.children
    );
  }
}
export { Warehouse, Building2 };
