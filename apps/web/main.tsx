import { createRoot } from "react-dom/client";
import { useEffect, useState, type ReactNode } from "react";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import {
  Boxes,
  ClipboardList,
  LayoutGrid,
  History,
  LogIn,
  LogOut,
  MapPin,
  Menu,
  Plus,
  RefreshCw,
  Search,
  Truck,
  X,
  Map,
  Eye,
  ShieldAlert,
  ArrowUpRight,
  ChevronRight,
  SunSnow,
} from "lucide-react";
import { type Board, type Need, type Lot } from "../../packages/contracts";
import { actor, board, Failure, login, logout, snapshot } from "./data";
import { useSync } from "./useSync";
import { active, matches, tasks, contains, type Task } from "./presentation";
import {
  Activity,
  Empty,
  Match,
  MissionCard,
  Panel,
  StableList,
  time,
} from "./ui";
import { Thread } from "./thread";
import { Editor, Workspace, type Edit } from "./workspace";
import {
  Dashboard,
  NeedDetail,
  Locations,
  LocationDetail,
  showName,
} from "./board";
import { Exceptions, IncidentReview } from "./exceptions";
import "./styles.css";
import "./workbench.css";

const client = new QueryClient();
function blocksBoard(error: unknown): error is Failure {
  return (
    error instanceof Failure &&
    ([401, 403].includes(error.status) || error.code === "WORKSPACE_LIMIT")
  );
}
if ("serviceWorker" in navigator)
  void navigator.serviceWorker.register("/sw.js").catch(() => {});
const brand = (
  <div className="logo">
    <img alt="" src="/mark.svg" />
    WarmRelay
  </div>
);
function App() {
  const query = useQuery({
    queryKey: ["board"],
    queryFn: board,
    retry: false,
    networkMode: "always",
    enabled: (q) => !blocksBoard(q.state.error),
    refetchInterval: (q) =>
      Math.min(30000, 5000 * 2 ** Math.min(q.state.fetchFailureCount, 3)),
    refetchOnWindowFocus: "always",
  });
  // An unresolved snapshot read is still loading. Only null means that
  // the device has no usable instructions for this actor.
  const [cached, cache] = useState<Board | null>();
  useEffect(() => {
    if (!query.isError || query.data || blocksBoard(query.error)) return;
    let current = true;
    void snapshot().then(
      (value) => {
        if (current) cache(value ?? null);
      },
      () => {
        if (current) cache(null);
      },
    );
    return () => {
      current = false;
    };
  }, [query.isError, query.data, query.error]);
  useEffect(() => {
    if (blocksBoard(query.error)) return;
    const update = () => void query.refetch();
    window.addEventListener("online", update);
    return () => window.removeEventListener("online", update);
  }, [query.refetch, query.error]);
  const b = query.data ?? cached;
  const auth =
    query.error instanceof Failure && [401, 403].includes(query.error.status);
  const limit =
    query.error instanceof Failure && query.error.code === "WORKSPACE_LIMIT";
  if (query.error instanceof Failure && query.error.status === 401)
    return (
      <main className="loading stack">
        {brand}
        <h1>Sign in to continue</h1>
        <p role="status">
          Session expired. Use the same account to recover saved actions on this
          device.
        </p>
        <button className="primary" onClick={login}>
          Sign in
        </button>
        <button className="text" onClick={() => void logout()}>
          Return to preview
        </button>
      </main>
    );
  if (query.error instanceof Failure && query.error.status === 403)
    return (
      <main className="loading stack">
        {brand}
        <h1>Drive access unavailable</h1>
        <p>
          Check your membership with the coordinator. Saved actions remain on
          this device.
        </p>
        <button className="secondary" onClick={() => void logout()}>
          Sign out
        </button>
      </main>
    );
  if (limit)
    return (
      <main className="loading stack">
        {brand}
        <h1>Drive exceeds workspace capacity</h1>
        <p>
          One category has more than 500 records. Totals are unavailable. Ask
          the drive operator to reconcile the complete ledger and plan a
          supported migration. Keep existing records and saved reports intact.
        </p>
        {query.error instanceof Failure && query.error.requestId && (
          <details>
            <summary>Support details</summary>Request {query.error.requestId}
          </details>
        )}
      </main>
    );
  const loading = query.isPending || cached === undefined;
  if (!b)
    return (
      <main className="loading stack" aria-busy={loading}>
        {brand}
        {loading ? (
          <>
            <p role="status">
              {query.isPending
                ? "Loading drive…"
                : "Checking saved instructions…"}
            </p>
            <div className="placeholders" />
            <div className="skeleton">
              <div />
              <div />
            </div>
          </>
        ) : (
          <section className="stack">
            <h1>The drive is unavailable</h1>
            <p>Check your connection. No changes have been confirmed.</p>
            <button className="primary" onClick={() => void query.refetch()}>
              Try again
            </button>
          </section>
        )}
      </main>
    );
  return (
    <Drive
      b={b}
      key={JSON.stringify([actor(b), b.session.role, b.session.siteIds])}
      refresh={async () => {
        const r = await query.refetch();
        return r.isSuccess ? r.data : undefined;
      }}
      online={!!query.data && !query.isError}
      auth={auth}
      revision={query.dataUpdatedAt}
    />
  );
}
type Modal = "nav" | "logout" | "record" | "match" | Edit;
function address() {
  return location.hash.replace(/^#\/?/, "") || "board";
}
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
    receiving = role === "receiving";
  const [path, pathTo] = useState(address),
    [modal, open] = useState<Modal>(),
    [editing, edit] = useState<Need | Lot>(),
    [picked, pick] = useState<Task>();
  const [term, search] = useState(""),
    [searchOpen, showSearch] = useState(false);
  const [kind, id] = path.split("/");
  const detail = [
    "need",
    "mission",
    "location",
    "incident",
    "activity",
  ].includes(kind);
  const screen = detail ? history.state?.screen || "board" : kind;
  function clear() {
    search("");
  }
  function go(to: string) {
    const layer = /^(mission|need|incident|location)\/|^activity$/.test(to);
    if (address() !== to)
      history.pushState(
        { screen: layer ? screen : to, nested: layer },
        "",
        "#/" + to,
      );
    pathTo(to);
    open(undefined);
    if (!layer) {
      clear();
      window.scrollTo(0, 0);
    }
  }
  function close() {
    if (modal) {
      open(undefined);
      return;
    }
    if (detail) {
      if (history.state?.nested) history.back();
      else {
        history.replaceState({}, "", "#/board");
        pathTo("board");
      }
    }
  }
  useEffect(() => {
    const change = () => {
      pathTo(address());
      open(undefined);
    };
    window.addEventListener("popstate", change);
    window.addEventListener("hashchange", change);
    return () => {
      window.removeEventListener("popstate", change);
      window.removeEventListener("hashchange", change);
    };
  }, []);
  const sync = useSync({
    b,
    refresh,
    online,
    auth,
    revision,
    onSaved() {
      if (modal) {
        open(undefined);
        return;
      }
      if (detail) close();
    },
    onConflict() {
      open(undefined);
      clear();
    },
  });
  const { execute, disabled, notice, queued, uncertain } = sync;
  const [draftId, trackDraft] = useState<string>();
  useEffect(() => {
    if (screen !== "board") trackDraft(undefined);
  }, [screen]);
  const all = tasks(b),
    live = all.filter((t) => t.m && active(t.m)),
    mine = vol && (all.find((t) => t.m && t.id === draftId) ?? live[0]);
  const ownLast = all
    .filter((t) => t.m && !active(t.m))
    .sort((a, c) => c.m!.updatedAt.localeCompare(a.m!.updatedAt))[0];
  const openCount = (b.incidents || []).filter(
    (i) => i.status === "OPEN",
  ).length;
  const editor = (k: Edit, item?: Need | Lot) => {
    edit(item);
    open(k);
  };
  const choose = (t: Task) => {
    pick(t);
    open("match");
  };
  const navEntries = [
    [
      "board",
      vol ? "My pickups" : receiving ? "Receiving" : "Overview",
      LayoutGrid,
      true,
    ],
    ["handoffs", "Live handoffs", Truck, true],
    ["inventory", "Inventory", Boxes, coord || preview],
    ["needs", "Needs", ClipboardList, !vol],
    ["exceptions", "Exceptions", ShieldAlert, coord],
    ["activity", "Activity", History, true],
    ["map", "Schematic", Map, coord || preview],
  ] as const;
  const nav = (
    <>
      <nav aria-label="Main">
        {navEntries
          .filter((x) => x[3])
          .map(([key, title, Icon]) => (
            <button
              key={key}
              aria-current={key === screen ? "page" : undefined}
              onClick={() => go(key)}
            >
              <Icon />
              {title}
              {key === "handoffs" && <span>{live.length}</span>}
              {key === "exceptions" && !!openCount && <span>{openCount}</span>}
            </button>
          ))}
      </nav>
      <div className="identity">
        <span className="avatar">{preview ? <Eye /> : name.slice(0, 1)}</span>
        <div>
          <strong>{preview ? "Preview" : name}</strong>
          <small>{preview ? "Read only" : role}</small>
        </div>
        <button
          className="icon"
          aria-label={preview ? "Sign in to the drive" : "Sign out"}
          onClick={() => (preview ? login() : open("logout"))}
        >
          {preview ? <LogIn /> : <LogOut />}
        </button>
      </div>
    </>
  );
  const recordActions = (
    <>
      {coord && (
        <button className="secondary" onClick={() => editor("stock")}>
          <Plus />
          Record stock
        </button>
      )}
      {(coord || receiving) && (
        <button className="primary" onClick={() => editor("need")}>
          <Plus />
          Record need
        </button>
      )}
    </>
  );
  const showFilter = screen !== "map" && !(screen === "board" && mine);
  const filter = (
    <div className="search">
      <Search />
      <input
        type="search"
        aria-label="Search sites, people, references"
        placeholder="Search this drive"
        value={term}
        onChange={(e) => search(e.target.value)}
      />
      {term && (
        <button aria-label="Clear search" className="icon" onClick={clear}>
          <X />
        </button>
      )}
    </div>
  );
  const thread = (t: Task, inline = false) => (
    <Thread
      key={t.id}
      trackDraft={inline ? trackDraft : undefined}
      b={b}
      t={t}
      execute={execute}
      queued={queued?.path === "missions/" + t.id + "/delivery-reports"}
      disabled={disabled}
      reportDisabled={sync.reportDisabled}
      go={go}
    />
  );
  const props = { b, all, term, clear, go };
  const actual = all.filter((t) => t.m && matches(term, t));
  const eligible = all.filter((t) => !t.m && matches(term, t));
  const handoffs = (list: Task[]) =>
    list.length ? (
      <StableList
        className="handoff-list"
        items={list}
        render={(t) => <MissionCard key={t.id} go={go} t={t} />}
      />
    ) : (
      <Empty reset={term ? clear : undefined}>
        {term
          ? "No handoffs match your search."
          : receiving
            ? "There are no arrivals for your site."
            : "No live handoffs yet. A pickup claim starts a handoff."}
      </Empty>
    );
  function workspace() {
    if (screen === "exceptions" && coord) return <Exceptions {...props} />;
    if (screen === "handoffs")
      return (
        <section className="stack">
          <h1>Live handoffs</h1>
          {handoffs(actual.filter((t) => active(t.m!)))}
          <h2>History</h2>
          {actual.some((t) => !active(t.m!)) ? (
            handoffs(actual.filter((t) => !active(t.m!)))
          ) : (
            <p>Completed handoffs and released reservations appear here.</p>
          )}
        </section>
      );
    if (screen === "map" && (coord || preview))
      return <Locations b={b} go={go} />;
    if (
      (screen === "inventory" && (coord || preview)) ||
      (screen === "needs" && !vol)
    )
      return (
        <Workspace
          b={b}
          inventory={screen === "inventory"}
          edit={editor}
          term={term}
          clear={clear}
          go={go}
        />
      );
    if (screen !== "board")
      return (
        <Empty>
          This view is unavailable to this account. Choose an item in the menu.
        </Empty>
      );
    if (vol)
      return mine ? (
        <section className="mission-page">
          <h1>My mission</h1>
          {thread(mine, true)}
        </section>
      ) : (
        <section className="stack">
          <h1>Available pickups</h1>
          {ownLast && <MissionCard t={ownLast} go={go} />}
          <p>
            Choose one pickup. The same blankets can appear in several matches
            until claimed.
          </p>
          {eligible.length ? (
            <StableList
              className="match-list"
              items={eligible}
              render={(t) => <Match key={t.id} choose={choose} t={t} />}
            />
          ) : (
            <Empty reset={term ? clear : undefined}>
              {term
                ? "No pickups match this search."
                : "No open pickups right now. Check back when the drive has matching stock."}
            </Empty>
          )}
        </section>
      );
    if (receiving)
      return (
        <section className="stack">
          <div className="eyebrow">
            <MapPin /> Receiving desk
          </div>
          <h1>{b.session.siteIds.map((id) => showName(b, id)).join(" · ")}</h1>
          <h2>Incoming handoffs</h2>
          {handoffs(
            actual
              .filter((t) => active(t.m!))
              .sort(
                (a, c) =>
                  Number(c.m!.state === "DELIVERY_REPORTED") -
                  Number(a.m!.state === "DELIVERY_REPORTED"),
              ),
          )}
          <div className="row spread">
            <h2>Your requests</h2>
            <button className="text" onClick={() => go("needs")}>
              Manage needs
              <ArrowUpRight />
            </button>
          </div>
          {b.needs
            .filter((n) => contains(term, n.id, showName(b, n.receivingSiteId)))
            .map((n) => (
              <button
                className="point surface row"
                key={n.id}
                onClick={() => go("need/" + n.id)}
              >
                {showName(b, n.receivingSiteId)} · {n.targetQty} requested ·{" "}
                {n.fulfilledQty} received
                <ChevronRight className="ml-auto" />
              </button>
            ))}
        </section>
      );
    return <Dashboard {...props} />;
  }
  const titles: Record<string, string> = {
    need: "Receiving need",
    mission: "Delivery thread",
    location: "Location",
    activity: "Activity",
    incident: "Incident review",
  };
  function selected(): ReactNode {
    if (kind === "incident" && coord) {
      const incident = b.incidents?.find((x) => x.id === id);
      const mission = b.missions.find((x) => x.id === incident?.missionId);
      if (incident && mission)
        return (
          <IncidentReview
            b={b}
            go={go}
            i={incident}
            m={mission}
            execute={execute}
            disabled={disabled}
          />
        );
    }
    if (kind === "activity") return <Activity b={b} />;
    if (kind === "location" && (coord || preview))
      return <LocationDetail {...props} id={id} />;
    const n = b.needs.find((x) => x.id === id);
    if (kind === "need" && n && !vol)
      return (
        <NeedDetail
          b={b}
          all={all}
          go={go}
          n={n}
          choose={choose}
          edit={(n) => editor("need", n)}
        />
      );
    const task = all.find((t) => t.m && t.m.id === id);
    if (kind === "mission" && task) return thread(task);
    return (
      <Empty>
        This item is no longer available to this account. Close to return to the
        drive.
      </Empty>
    );
  }
  const modalTitle =
    modal === "nav"
      ? "WarmRelay"
      : modal === "match"
        ? "Review match"
        : modal === "record"
          ? "Record items"
          : modal === "logout"
            ? "Sign out"
            : modal === "adjust"
              ? "Correct available stock"
              : editing
                ? "Amend need"
                : "Record " + modal;
  return (
    <div className="shell">
      <aside>
        {brand}
        <div className="workspace-name">
          <SunSnow />
          <div>
            Winter drive<small>Delhi · Fictional data</small>
          </div>
        </div>
        {nav}
      </aside>
      <main>
        <header className="top">
          <div className="mobile row">
            <button
              className="icon"
              aria-label="Menu"
              onClick={() => open("nav")}
            >
              <Menu />
            </button>
            {brand}
          </div>
          <div className="desktop title">
            <b>Delhi winter drive</b>
            <small>
              {preview ? "Sample drive — read-only" : "Fictional sample drive"}
            </small>
          </div>
          {showFilter && <div className="desktop search-bar">{filter}</div>}
          <div className="fresh">
            <span className={"live " + (!online ? "unavailable" : "")}>
              <i />
              {online ? "Synced" : auth ? "Sign in" : "Last sync"} {time(b.now)}{" "}
              IST
            </span>
            <button
              className="icon"
              aria-label="Refresh drive"
              onClick={() => void refresh()}
            >
              <RefreshCw />
            </button>
          </div>
          <div className="desktop row">{recordActions}</div>
          <div className="mobile row">
            {showFilter && (
              <button
                className="icon"
                aria-label="Search"
                onClick={() => showSearch(!searchOpen)}
              >
                <Search />
              </button>
            )}
            {coord ? (
              <button className="primary" onClick={() => open("record")}>
                <Plus />
                Record
              </button>
            ) : (
              receiving && (
                <button className="primary" onClick={() => editor("need")}>
                  Record need
                </button>
              )
            )}
          </div>
          {preview && (
            <button className="text" onClick={login}>
              Sign in
            </button>
          )}
        </header>
        <div className="mobile phone-info">
          <span>
            {preview
              ? "Fictional drive · Read only"
              : "Delhi · Fictional sample"}
          </span>
          <span className={"live " + (!online ? "unavailable" : "")}>
            <i />
            {online ? "Synced" : "Last sync"} {time(b.now)} IST
          </span>
        </div>
        {searchOpen && showFilter && (
          <div className="mobile phone-filter">{filter}</div>
        )}
        <div className="content">
          {!detail && !modal && notice}
          {workspace()}
        </div>
      </main>
      {detail && (
        <Panel key={path} title={titles[kind]} close={close}>
          {!modal && notice}
          {selected()}
        </Panel>
      )}
      {modal && (
        <Panel key={modal} title={modalTitle} close={close}>
          {notice}
          {modal === "nav" ? (
            nav
          ) : modal === "record" ? (
            <div className="stack">{recordActions}</div>
          ) : modal === "logout" ? (
            <div className="stack">
              <p>
                {queued || uncertain
                  ? "Saved work remains on this device for " +
                    name +
                    ". Finish it before clearing browser storage."
                  : "Sign out of this drive?"}
              </p>
              <button className="primary" onClick={() => void logout()}>
                Sign out
              </button>
            </div>
          ) : modal === "match" && picked ? (
            thread(picked)
          ) : (
            <fieldset disabled={disabled}>
              <Editor
                kind={modal as Edit}
                b={b}
                item={editing}
                execute={execute}
              />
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
