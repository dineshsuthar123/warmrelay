import { createRoot } from "react-dom/client";
import { useEffect, useRef, useState } from "react";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import {
  ArrowRight,
  Boxes,
  CheckCheck,
  ClipboardList,
  Clock3,
  History,
  LayoutDashboard,
  LogIn,
  LogOut,
  MapPin,
  Menu,
  PackageOpen,
  Plus,
  RefreshCw,
  Search,
  Truck,
  WifiOff,
  X,
  CalendarDays,
  ArrowUpRight,
  ChevronRight,
  Building2,
  Warehouse,
  Eye,
} from "lucide-react";
import {
  type Board,
  type Need,
  type Lot,
  commands,
} from "../../packages/contracts";
import {
  actor,
  board,
  clearPending,
  Failure,
  type Intent,
  login,
  logout,
  pending,
  savePending,
  send,
  snapshot,
  storage,
  updateOutbox,
} from "./data";
import {
  active,
  Activity,
  attention,
  Card,
  ContextBoundary,
  date,
  Panel,
  tasks,
  time,
  type Execute,
  type Task,
} from "./ui";
import { Schematic } from "./schematic";
import { Thread } from "./thread";
import { Editor, Workspace, type Edit } from "./workspace";
import "./styles.css";
const client = new QueryClient();
if ("serviceWorker" in navigator)
  void navigator.serviceWorker.register("/sw.js").catch(() => {});
function App() {
  const query = useQuery({
    queryKey: ["board"],
    queryFn: board,
    retry: false,
    networkMode: "always",
    refetchInterval: 5000,
    refetchOnWindowFocus: "always",
  });
  const [cached, cache] = useState<Board>();
  useEffect(() => {
    if (query.isError && !query.data) void snapshot().then(cache);
  }, [query.isError, query.data]);
  useEffect(() => {
    const update = () => void query.refetch();
    window.addEventListener("online", update);
    return () => window.removeEventListener("online", update);
  }, []);
  const b = query.data ?? cached;
  const auth =
    query.error instanceof Failure && [401, 403].includes(query.error.status);
  if (!b)
    return (
      <main className="loading stack" aria-busy={query.isPending}>
        <div className="logo">
          <img src="/mark.svg" alt="" />
          WarmRelay
        </div>
        {query.isPending ? (
          <>
            <p role="status">Loading drive…</p>
            <div className="placeholders" />
            <div className="skeleton">
              <div />
              <div />
            </div>
          </>
        ) : (
          <section className="stack">
            <h2>{auth ? "Sign in to continue" : "The drive is unavailable"}</h2>
            <p>
              {auth
                ? "Use the same account to recover pending actions."
                : "Check your connection. No changes have been confirmed."}
            </p>
            <button
              className="primary"
              onClick={auth ? login : () => void query.refetch()}
            >
              {auth ? "Sign in" : "Try again"}
            </button>
            {auth && (
              <button className="text" onClick={() => void logout()}>
                Return to preview
              </button>
            )}
          </section>
        )}
      </main>
    );
  return (
    <Drive
      b={b}
      key={actor(b)}
      refresh={async () => {
        const r = await query.refetch();
        return r.isSuccess ? r.data : undefined;
      }}
      online={!query.isError}
      auth={auth}
      revision={query.dataUpdatedAt}
    />
  );
}
type Screen = "Dispatch board" | "Inventory" | "Needs";
type Drawer = Edit | "activity" | "thread" | "nav" | "logout";
function Drive({
  b,
  refresh,
  online,
  auth,
  revision,
}: {
  b: Board;
  refresh: () => Promise<Board | undefined>;
  online: boolean;
  auth: boolean;
  revision: number;
}) {
  const { role, name } = b.session,
    coord = role === "coordinator",
    vol = role === "volunteer",
    preview = role === "public",
    receiving = role === "receiving",
    who = actor(b);
  const [screen, view] = useState<Screen>("Dispatch board"),
    [drawer, open] = useState<Drawer>(),
    [focus, select] = useState<Task>(),
    [editing, edit] = useState<Need | Lot>();
  const [message, say] = useState(""),
    [busy, working] = useState(""),
    [uncertain, check] = useState<Intent | null>(() => pending(who)),
    [queued, queue] = useState<Intent>(),
    [ready, loaded] = useState(false),
    lock = useRef(false);
  const [confirmDiscard, discard] = useState(false);
  const [filter, filterBy] = useState(""),
    [search, showSearch] = useState(false),
    [tab, setTab] = useState("All"),
    [context, map] = useState(false);
  const all = tasks(b),
    current = vol && all.find((x) => x.m && active(x.m));
  const alerts = all.filter((x) => attention(x, b.now));
  const [underPointer, hold] = useState<string[]>([]);
  const eligible = all.filter(
    (x) =>
      (tab === "All"
        ? !x.m || active(x.m)
        : tab === "Suggested"
          ? !x.m
          : tab === "Active"
            ? x.m && active(x.m)
            : x.m && !active(x.m)) &&
      [x.from.name, x.to.name, x.l.id, x.m?.volunteerName, x.m?.state]
        .join(" ")
        .toLowerCase()
        .includes(filter.trim().toLowerCase()),
  );
  // Retain the relative order of existing cards while the pointer is in the queue.
  const ranks = new Map(underPointer.map((id, index) => [id, index]));
  const filtered = underPointer.length
    ? eligible.sort(
        (a, c) => (ranks.get(a.id) ?? Infinity) - (ranks.get(c.id) ?? Infinity),
      )
    : eligible;
  const selected = filtered.find((x) => x.id === focus?.id) ?? filtered[0];
  const reviewing = focus?.m ? all.find((x) => x.id === focus.id) : focus;
  const last = all
    .filter((x) => x.m && !active(x.m))
    .sort((a, c) => c.m!.updatedAt.localeCompare(a.m!.updatedAt))[0];
  const close = () => open(undefined);
  const [staleAfterWrite, staleWrite] = useState(false);
  useEffect(() => {
    staleWrite(false);
  }, [revision]);
  useEffect(() => {
    if (!message || uncertain || !online) return;
    const timer = setTimeout(() => say(""), 12000);
    return () => clearTimeout(timer);
  }, [message, uncertain, online]);
  const panel = (t: Task) => {
    select(t);
    open("thread");
  };
  const editor = (k: Edit, x?: Need | Lot) => {
    edit(x);
    open(k);
  };
  function navigate(s: Screen) {
    view(s);
    close();
    map(false);
    window.scrollTo(0, 0);
  }
  useEffect(() => {
    void storage
      .then((db) => db.get("reports", who))
      .then((op) => {
        queue(op);
        loaded(true);
      })
      .catch(() =>
        say("Device storage unavailable. Reports cannot be queued."),
      );
  }, [who]);
  async function commit(op: Intent) {
    if (lock.current || op.actor !== who) return false;
    lock.current = true;
    const report = op.command === "delivery-reports";
    working(
      op.command === "reserve"
        ? "Checking availability…"
        : op.command === "pickup"
          ? "Checking collection with the server…"
          : "Saving…",
    );
    say("");
    let durable = false;
    try {
      if (report) {
        const saved = await updateOutbox(op);
        queue(saved);
        durable = true;
        if (saved?.key !== op.key) {
          say("Another report is pending. Sync it before continuing.");
          return false;
        }
      } else savePending(op);
      const result = await send(op);
      if (report) queue(await updateOutbox(op, true));
      else {
        clearPending(who);
        check(null);
      }
      const next = await refresh();
      if (op.command !== "locations" || uncertain) close();
      if (!next) {
        staleWrite(true);
        say(
          "Server saved the action. Refresh to see current status. Do not repeat the handoff.",
        );
        return true;
      }
      const m = next?.missions.find((x) => x.id === result.id);
      say(
        report
          ? result.outcome === "INCIDENT"
            ? "Delivery conflicts with the assignment. Incident saved for review."
            : result.outcome === "DELIVERED"
              ? "Already confirmed received."
              : "Report received. Waiting for the receiving site to confirm."
          : op.command === "reserve"
            ? m?.state === "RESERVED"
              ? "Pickup reserved. Confirm collection online."
              : "Reservation checked. See current status."
            : op.command === "pickup"
              ? "Collection confirmed online."
              : op.command === "receipts"
                ? "Receipt confirmed."
                : op.command === "incidents"
                  ? "Incident recorded. Review the handoff."
                  : op.command === "reroute-acceptances"
                    ? "Destination updated. Follow the accepted instructions."
                    : op.command === "reroute-proposals"
                      ? "Proposal sent. The volunteer must accept before the destination changes."
                      : "Change saved.",
      );
      return true;
    } catch (error) {
      if (report) {
        if (!durable)
          say(
            "Could not save this report on this device. Free up storage and try again.",
          );
        if (error instanceof Failure && error.status < 500)
          say(
            error.status === 401
              ? "Sign in as the same volunteer to send your report."
              : error.message,
          );
        return false;
      }
      if (
        !(error instanceof Failure) ||
        error.status >= 500 ||
        [401, 429].includes(error.status)
      ) {
        check(op);
        say(
          error instanceof Failure && error.status === 401
            ? "Sign in again to check this action."
            : "",
        );
      } else {
        clearPending(who);
        check(null);
        const fresh = await refresh();
        if (op.command === "reserve") {
          close();
          filterBy("");
          setTab("All");
          map(false);
          const alt = fresh && tasks(fresh).find((t) => !t.m);
          select(alt);
          say(
            error.message +
              (alt
                ? " " +
                  alt.q +
                  " blankets are still available at " +
                  alt.from.name +
                  " for " +
                  alt.to.name +
                  "."
                : ""),
          );
        } else say(error.message);
      }
      return false;
    } finally {
      working("");
      lock.current = false;
    }
  }
  const execute: Execute = async (command, path, body) => {
    if (uncertain || queued || !ready || lock.current) return false;
    if (command === "reserve" || command === "reroute-acceptances") {
      const other = await (await storage).get("reports", who);
      if (other) {
        queue(other);
        say("Sync the existing delivery report first.");
        return false;
      }
    }
    const input = commands[command].safeParse(body);
    if (!input.success) {
      say("Check the required fields, counts and times.");
      return false;
    }
    return commit({
      command,
      path,
      body: input.data,
      key: crypto.randomUUID(),
      created: Date.now(),
      actor: who,
    });
  };
  useEffect(() => {
    if (queued && online && !auth && Date.now() - queued.created < 86400000)
      void commit(queued);
  }, [revision, ready]);
  const notice = (
    <div className="notices" role="status">
      {!online && (auth || !queued) && (
        <div className="notice warn">
          <WifiOff />
          <span>
            {auth
              ? "Sign in again with the same account."
              : "Offline or service unavailable. Showing saved information."}
          </span>
          <button
            className="text"
            onClick={auth ? login : () => void refresh()}
          >
            {auth ? "Sign in" : "Retry connection"}
          </button>
        </div>
      )}
      {message && (
        <div className="notice spread dismissible">
          <span>{message}</span>
          <button className="icon" aria-label="Dismiss" onClick={() => say("")}>
            <X />
          </button>
        </div>
      )}
      {uncertain && (
        <div className="notice warn">
          Outcome unknown.{" "}
          {uncertain.command === "pickup"
            ? "Do not take the blankets yet. "
            : ""}
          The server may have saved this action.{" "}
          <button
            className="secondary"
            disabled={!!busy}
            onClick={() => void commit(uncertain)}
          >
            Check and retry safely
          </button>
          {!auth && message.startsWith("Sign in") ? (
            <button className="text" onClick={login}>
              Sign in
            </button>
          ) : null}
        </div>
      )}
      {queued && (
        <div className="notice warn">
          <b>Saved on this device</b>
          <span>
            Pending sync ·{" "}
            {Math.max(0, Math.floor((Date.now() - queued.created) / 60000))}{" "}
            min.{" "}
            {Date.now() - queued.created >= 86400000
              ? "Automatic sync paused after 24 hours. Check the destination before retrying."
              : "Reconnect to send your delivery report."}
          </span>
          <button
            className="text"
            disabled={!!busy}
            onClick={() => void commit(queued)}
          >
            Retry sync
          </button>
          {confirmDiscard ? (
            <div>
              <p>
                Discard this device copy only? A previously sent report may
                already be on the server. Check activity first.
              </p>
              <button
                className="secondary"
                disabled={!!busy}
                onClick={async () => {
                  queue(await updateOutbox(queued, true));
                  discard(false);
                }}
              >
                Discard device copy
              </button>
              <button className="text" onClick={() => discard(false)}>
                Keep report
              </button>
            </div>
          ) : (
            <button
              className="text"
              disabled={!!busy}
              onClick={() => discard(true)}
            >
              Manage report
            </button>
          )}
        </div>
      )}
      {busy && <div className="notice">{busy}</div>}
    </div>
  );
  const disabled = !!busy || !!uncertain || !ready || staleAfterWrite;
  const thread = (t: Task) => (
    <fieldset disabled={disabled}>
      <Thread
        key={t.id + "-" + t.m?.version}
        b={b}
        t={t}
        execute={execute}
        queued={!!queued}
      />
    </fieldset>
  );
  const title = vol
    ? current
      ? "My mission"
      : "Available pickups"
    : receiving
      ? "Receiving panel"
      : "Tonight’s blanket drive";
  const brand = (
    <div className="logo">
      <img alt="" src="/mark.svg" />
      WarmRelay
    </div>
  );
  const nav = (
    <>
      <div className="campaign">
        <span>WORKSPACE</span>
        <strong>Winter drive</strong>
        <small>
          <MapPin /> Delhi · Fictional sample
        </small>
      </div>
      <nav aria-label="Main">
        {(
          [
            [
              "Dispatch board",
              LayoutDashboard,
              vol ? "My pickups" : receiving ? "Receiving" : "Dispatch board",
            ],
            ["Inventory", Boxes, "Inventory"],
            ["Needs", ClipboardList, "Needs"],
          ] as const
        ).map(([s, Icon, label]) =>
          s !== "Dispatch board" &&
          (vol || (s === "Inventory" && receiving)) ? null : (
            <button
              key={s}
              aria-current={screen === s ? "page" : undefined}
              onClick={() => navigate(s)}
            >
              <Icon />
              {label}
            </button>
          ),
        )}
        <button onClick={() => open("activity")}>
          <History />
          Activity
        </button>
      </nav>
      <div className="bottom">
        <div className="skyline" aria-hidden="true" />
        <div className="identity">
          <span className="avatar">{preview ? <Eye /> : name.slice(0, 1)}</span>
          <div>
            <strong>{preview ? "Preview" : name}</strong>
            <small>{preview ? "Read only" : role}</small>
          </div>
          <button
            className="icon"
            aria-label={preview ? "Sign in" : "Sign out"}
            onClick={() => (preview ? login() : open("logout"))}
          >
            {preview ? <LogIn /> : <LogOut />}
          </button>
        </div>
      </div>
    </>
  );
  const boardView = screen === "Dispatch board";
  const button = (kind: "stock" | "need") => (
    <button
      className={kind === "stock" ? "primary" : "secondary"}
      onClick={() => editor(kind)}
    >
      <Plus />
      Record {kind}
    </button>
  );
  const showMetrics = (coord || preview) && boardView;
  const inspect = (t: Task) => {
    select(t);
    if ((t.m && !receiving) || vol || window.innerWidth < 900) panel(t);
  };
  return (
    <div className="shell">
      <aside>
        {brand}
        {nav}
      </aside>
      <main>
        <header className="top row spread">
          <div className="row">
            <button
              className="icon mobile"
              aria-label="Menu"
              onClick={() => open("nav")}
            >
              <Menu />
            </button>
            <div className="mobile">{brand}</div>
            <b className="desktop">{screen}</b>
            <span className="sample">
              {preview ? "Sample drive — read-only" : "Sample drive"}
            </span>
          </div>
          <div className="row">
            <span className="live">
              <i />
              {online ? "Connected" : "Offline"}
            </span>
            <button
              className="icon"
              aria-label="Refresh drive"
              onClick={() => void refresh()}
            >
              <RefreshCw />
            </button>
            {preview && (
              <button className="text" onClick={login}>
                Sign in
              </button>
            )}
          </div>
        </header>
        <div className="content">
          <small className="mobile sample-caption">
            {preview
              ? "Sample drive — read-only"
              : "Sample drive · Fictional data"}
          </small>
          <div className="heading row spread wrap">
            <div>
              <h1>{boardView ? title : screen}</h1>
              <p className="row">
                <CalendarDays />
                {date(b.now)} · {time(b.now)} IST
                <span className="dot" />
                <MapPin /> Delhi
              </p>
            </div>
            {(coord || receiving) && (
              <div className="row actions">
                {screen !== "Inventory" && button("need")}
                {coord && screen !== "Needs" && button("stock")}
              </div>
            )}
          </div>
          {!drawer && notice}
          {showMetrics && (
            <section className="metrics" aria-label="Blanket counts">
              {(
                [
                  ["Available", "availableQty", PackageOpen, "clay"],
                  ["Reserved", "reservedQty", Clock3, "gold"],
                  ["In transit", "inTransitQty", Truck, "blue"],
                  ["Confirmed received", "deliveredQty", CheckCheck, "sage"],
                ] as const
              ).map(([label, k, Icon, tone]) => (
                <div key={k}>
                  <i className={tone}>
                    <Icon />
                  </i>
                  <div>
                    <small>{label}</small>
                    <strong>{b.lots.reduce((a, x) => a + x[k], 0)}</strong>
                  </div>
                </div>
              ))}
            </section>
          )}
          {!boardView ? (
            <Workspace b={b} inventory={screen === "Inventory"} edit={editor} />
          ) : current ? (
            <section className="single">{thread(current)}</section>
          ) : (
            <>
              {alerts.map((t) => (
                <button
                  key={t.id}
                  className="notice warn spread"
                  onClick={() => panel(t)}
                >
                  {attention(t, b.now)} · {t.q} blankets · {t.to.name}
                  <ChevronRight />
                </button>
              ))}
              {last && vol && (
                <button className="notice spread" onClick={() => panel(last)}>
                  Last mission ·{" "}
                  {last.m?.state === "DELIVERED"
                    ? "Receipt confirmed"
                    : last.m?.state === "EXPIRED"
                      ? "Reservation expired. Claim again to continue."
                      : last.m?.state.toLowerCase()}{" "}
                  · {last.q} blankets <ChevronRight />
                </button>
              )}
              {!receiving && (
                <button
                  className="secondary mobile toggle"
                  onClick={() => map(!context)}
                >
                  {context ? "Show task list" : "Show schematic"}
                </button>
              )}
              <div
                className={
                  "board " +
                  (context ? "context " : "") +
                  (receiving ? "receive" : "")
                }
              >
                <section className="queue">
                  <div className="row spread">
                    <h2>
                      {receiving ? "Incoming missions" : "Dispatch queue"}{" "}
                      <span className="count">{filtered.length}</span>
                    </h2>
                    <button
                      className="icon"
                      aria-label="Search tasks"
                      onClick={() => {
                        showSearch(!search);
                        filterBy("");
                      }}
                    >
                      {search ? <X /> : <Search />}
                    </button>
                  </div>
                  {search && (
                    <input
                      type="search"
                      aria-label="Filter tasks"
                      autoFocus
                      placeholder="Search location, volunteer or lot"
                      value={filter}
                      onChange={(e) => filterBy(e.target.value)}
                    />
                  )}
                  <div className="tabs">
                    {(receiving
                      ? ["All", "History"]
                      : ["All", "Suggested", "Active", "History"]
                    ).map((x) => (
                      <button
                        key={x}
                        aria-pressed={tab === x}
                        onClick={() => setTab(x)}
                      >
                        {x}
                      </button>
                    ))}
                  </div>
                  <div
                    className="cards"
                    onPointerEnter={(e) => {
                      if (e.pointerType === "mouse")
                        hold(filtered.map((x) => x.id));
                    }}
                    onPointerLeave={() => hold([])}
                  >
                    {filtered.map((t) => (
                      <Card
                        key={t.id}
                        t={t}
                        now={b.now}
                        selected={selected?.id === t.id}
                        click={() => inspect(t)}
                      />
                    ))}
                    {!filtered.length && (
                      <div className="empty stack">
                        <PackageOpen />
                        <h3>
                          {filter || tab !== "All"
                            ? "No matching tasks"
                            : receiving
                              ? "No incoming missions"
                              : "No pickups available"}
                        </h3>
                        {filter || tab !== "All" ? (
                          <button
                            className="text"
                            onClick={() => {
                              filterBy("");
                              setTab("All");
                            }}
                          >
                            Clear filters
                          </button>
                        ) : (
                          <p>
                            {receiving
                              ? "New assignments for your site will appear here."
                              : coord
                                ? "Record inspected stock and an open need to see a match."
                                : "Check back when stock and open needs match."}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </section>
                {receiving ? (
                  <section className="contextpanel desktop">
                    {selected ? (
                      thread(selected)
                    ) : (
                      <Workspace b={b} inventory={false} edit={editor} />
                    )}
                  </section>
                ) : (
                  <section className="contextpanel">
                    <header className="row spread wrap">
                      <h2>Drive overview</h2>
                      <div className="legend row">
                        <Warehouse /> Collection <Building2 /> Receiving
                      </div>
                    </header>
                    <ContextBoundary>
                      <Schematic
                        b={b}
                        t={selected}
                        choose={(id) => {
                          const t = all.find(
                            (x) => x.from.id === id || x.to.id === id,
                          );
                          if (t) {
                            setTab("All");
                            filterBy("");
                            select(t);
                          } else say("No current task for this location.");
                        }}
                      />
                    </ContextBoundary>
                    {selected && (
                      <footer className="row spread wrap">
                        <div>
                          <small>
                            {selected.m ? "Assignment" : "Suggested match"}
                          </small>
                          <strong>
                            {selected.from.name.replace(
                              " Collection Point",
                              "",
                            )}{" "}
                            <ArrowRight /> {selected.to.name}{" "}
                            <span>· {selected.q} blankets</span>
                          </strong>
                        </div>
                        <button
                          className="secondary review"
                          onClick={() => panel(selected)}
                        >
                          {selected.m
                            ? "View handoff"
                            : vol
                              ? "Review pickup"
                              : "Review match"}
                          <ArrowUpRight />
                        </button>
                      </footer>
                    )}
                  </section>
                )}
              </div>
            </>
          )}
        </div>
      </main>
      {drawer && (
        <Panel
          key={drawer}
          title={
            drawer === "nav"
              ? "WarmRelay"
              : drawer === "thread"
                ? reviewing?.m
                  ? "Delivery thread"
                  : "Review match"
                : drawer === "activity"
                  ? "Activity"
                  : drawer === "logout"
                    ? "Sign out"
                    : drawer === "adjust"
                      ? "Correct available stock"
                      : editing
                        ? "Amend need"
                        : "Record " + drawer
          }
          close={close}
        >
          {notice}
          {drawer === "nav" ? (
            nav
          ) : drawer === "logout" ? (
            <div className="stack">
              <p>
                {queued || uncertain
                  ? "Pending work will stay on this device. Sign back in as " +
                    name +
                    " to finish it. Clearing browser storage will discard pending actions."
                  : "Sign out of this drive?"}
              </p>
              <button className="primary" onClick={() => void logout()}>
                Sign out
              </button>
            </div>
          ) : drawer === "activity" ? (
            <Activity b={b} />
          ) : drawer === "thread" ? (
            reviewing ? (
              thread(reviewing)
            ) : (
              <p>This assignment has changed. Close to refresh.</p>
            )
          ) : (
            <fieldset disabled={disabled}>
              <Editor kind={drawer} b={b} item={editing} execute={execute} />
            </fieldset>
          )}
        </Panel>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={client}>
    <App />
  </QueryClientProvider>,
);
