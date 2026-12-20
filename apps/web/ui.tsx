import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  X,
  Clock3,
  Truck,
  PackageCheck,
  ClipboardCheck,
  RotateCcw,
  Ban,
  Hourglass,
  ChevronRight,
  Warehouse,
  ArrowRight,
  AlertTriangle,
} from "lucide-react";
import type { Board, Mission, Command, Input } from "../../packages/contracts";
import { type Task, short, stages, active } from "./presentation";
export { type Task, active, stages, stale, tasks } from "./presentation";
export type Execute = <K extends Command>(
  command: K,
  path: string,
  body: Input<K>,
) => Promise<boolean>;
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
export function Panel({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    titleId = useId();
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
      data-focus={[
        "Location",
        "Receiving need",
        "Delivery thread",
        "Review match",
        "Inspected stock",
        "Incident review",
      ].includes(title)}
      aria-labelledby={titleId}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <article>
        <header className="row spread">
          <h2 id={titleId}>{title}</h2>
          <button className="icon" aria-label="Close panel" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </article>
    </dialog>
  );
}
export function Activity({
  b,
  id,
  excerpt,
}: {
  b: Board;
  id?: string;
  excerpt?: (route: string) => void;
}) {
  const list = b.activity.filter((x) => !id || id === x.missionId);
  return (
    <section className={excerpt ? "folio record-excerpt" : "folio"}>
      <div className="folio-heading">
        {excerpt ? (
          <h2>Drive record</h2>
        ) : id ? (
          "Handoff #" + short(id)
        ) : (
          "Drive record"
        )}
        <small>Recent events only · Times in IST</small>
        {excerpt && (
          <button className="text" onClick={() => excerpt("activity")}>
            View recent activity <ArrowRight />
          </button>
        )}
      </div>
      {list.length ? (
        <StableList
          as="ol"
          className="activity"
          items={list}
          limit={excerpt ? 5 : undefined}
          render={(x) => (
            <li key={x.id}>
              <b>
                {x.actor} {x.message}
              </b>
              {x.reason && <p>{x.reason}</p>}
              <small>
                <time dateTime={x.at}>{stamp(x.at)} IST</time>
                {x.missionId && " · #" + short(x.missionId)}
              </small>
              {excerpt &&
                x.missionId &&
                b.missions.some((m) => m.id === x.missionId) && (
                  <button
                    className="text"
                    onClick={() => excerpt("mission/" + x.missionId)}
                  >
                    View handoff #{short(x.missionId)} <ArrowRight />
                  </button>
                )}
            </li>
          )}
        />
      ) : (
        <p>
          {excerpt
            ? "No recent events. Reservations, receipts, returns and corrections will appear here."
            : "Handoffs and changes will appear here."}
        </p>
      )}
    </section>
  );
}
const statusIcons = {
  RESERVED: Clock3,
  IN_TRANSIT: Truck,
  DELIVERY_REPORTED: ClipboardCheck,
  DELIVERED: PackageCheck,
  EXPIRED: Hourglass,
  RETURNED: RotateCcw,
  CANCELLED: Ban,
};
export function Status({ m }: { m: Mission }) {
  const Icon = statusIcons[m.state];
  return (
    <span className={"status " + m.state}>
      <Icon />
      {stages[m.state]}
    </span>
  );
}
export function MissionCard({
  t,
  go,
}: {
  t: Task;
  go: (route: string) => void;
}) {
  const m = t.m!;
  return (
    <button className="mission-card" onClick={() => go("mission/" + m.id)}>
      <span className="row spread wrap">
        <b>{blankets(m.quantity)}</b>
        <Status m={m} />
      </span>
      <span className="row">
        {m.volunteerName} <ArrowRight /> {t.to.name}
        <ChevronRight className="ml-auto" />
      </span>
      <small>
        #{short(m.id)} ·{" "}
        {m.receiptConfirmedAt
          ? "Received " + stamp(m.receiptConfirmedAt)
          : m.returnConfirmedAt
            ? "Returned " + stamp(m.returnConfirmedAt)
            : m.deliveryReportedAt
              ? "Reported " + stamp(m.deliveryReportedAt)
              : t.from.name}
      </small>
      {m.attentionReason && (
        <span className="warning">
          <AlertTriangle />{" "}
          {active(m)
            ? "Custody awaiting reconciliation"
            : "Evidence needs review"}
        </span>
      )}
    </button>
  );
}
export function Match({ t, choose }: { t: Task; choose: (x: Task) => void }) {
  return (
    <button className="match" onClick={() => choose(t)}>
      <span className="row spread wrap">
        <strong>{blankets(t.q)}</strong>
        {t.n.urgency === "HIGH" && (
          <span className="badge amber">High priority</span>
        )}
      </span>
      <span className="row">
        <Warehouse />
        {t.from.name} <ArrowRight />
        {t.to.name}
      </span>
      <small className="row spread">
        Lot {short(t.l.id)} · Deliver by {stamp(t.n.end)}
        <ChevronRight />
      </small>
    </button>
  );
}
export function StableList<T extends { id: string }>({
  items,
  render,
  className = "",
  as: Container = "div",
  limit,
}: {
  items: T[];
  render: (t: T) => ReactNode;
  className?: string;
  as?: "div" | "ol";
  limit?: number;
}) {
  const [order, freeze] = useState<string[]>([]);
  const pointer = useRef(false),
    keyboard = useRef(false);
  const hold = () =>
    freeze((prev) => (prev.length ? prev : items.map((t) => t.id)));
  const release = () => {
    if (!pointer.current && !keyboard.current) freeze([]);
  };
  const rank = new Map(order.map((id, i) => [id, i]));
  const shown = order.length
    ? [...items].sort(
        (a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity),
      )
    : items;
  return (
    <Container
      className={className}
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") {
          pointer.current = true;
          hold();
        }
      }}
      onPointerLeave={() => {
        pointer.current = false;
        release();
      }}
      onFocus={() => {
        keyboard.current = true;
        hold();
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          keyboard.current = false;
          release();
        }
      }}
    >
      {/* Limit only after applying the held order. Polling cannot push a
          focused entry out of the excerpt while it's still in the board. */}
      {(limit ? shown.slice(0, limit) : shown).map(render)}
    </Container>
  );
}
export function Empty({
  children,
  reset,
}: {
  children: ReactNode;
  reset?: () => void;
}) {
  return (
    <section className="empty">
      <p>{children}</p>
      {reset && (
        <button className="text" onClick={reset}>
          Clear filters
        </button>
      )}
    </section>
  );
}
