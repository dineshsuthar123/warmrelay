import { createRoot } from "react-dom/client";
import {
  StrictMode,
  useMemo,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, ArrowUpRight, Search, X } from "lucide-react";
import { type Board, type Need, type Lot } from "../../packages/contracts";
import { actor, board, Failure, login, logout, snapshot } from "./data";
import { useSync } from "./useSync";
import {
  active,
  matches,
  tasks,
  contains,
  decisions,
  totals,
  sortedNeeds,
  stages,
  short,
  type Task,
} from "./presentation";
import {
  Activity,
  Empty,
  Match,
  Panel,
  StableList,
  stamp,
  blankets,
} from "./ui";
import { LotFold, CustodyStrand, Coverage } from "./cloth";
import { Thread } from "./thread";
import { Editor, Workspace, type Edit } from "./workspace";
import {
  Register,
  NeedDetail,
  Locations,
  LocationDetail,
  showName,
} from "./board";
import { Exceptions, IncidentReview } from "./exceptions";
import "./styles.css";
import "./workbench.css";
import "./experience/atlas.css";
import "./cloth.css";
import { ExperienceShell, Settings } from "./experience/ExperienceShell";
import { projectBoard, type Focus } from "./experience/projectBoard";
import { useExperience } from "./experience/useExperience";
import { Launcher } from "./experience/Launcher";

const client = new QueryClient();
function blocksBoard(error: unknown): error is Failure {
  return (
    error instanceof Failure &&
    ([401, 403].includes(error.status) || error.code === "WORKSPACE_LIMIT")
  );
}
// The first poster is visible before optional 3D. Request just the matching
// image on root navigation, while waiting for the authorized board.
if (!location.hash && !location.search) {
  const poster = document.createElement("link");
  poster.rel = "preload";
  poster.as = "image";
  poster.fetchPriority = "high";
  poster.href = matchMedia("(max-width:849px)").matches
    ? new URL("./experience/art/city-portrait.webp", import.meta.url).href
    : new URL("./experience/art/city.webp", import.meta.url).href;
  document.head.append(poster);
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
            <div className="cloth-loading" aria-hidden="true">
              <div className="fold-edge" />
              <span />
              <span />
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
type Modal = "launcher" | "logout" | "settings" | "matches" | "match" | Edit;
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
    [selection, select] = useState(""),
    [inspection, inspect] = useState<Pick<Focus, "branch" | "inspect">>({}),
    [highlight, light] = useState<Focus["highlight"]>();
  useEffect(() => {
    inspect({});
    light(undefined);
  }, [path, modal]);
  const [kind, id] = path.split("/");
  const detail = [
    "lot",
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
    const layer = /^(mission|need|lot|incident|location)\/|^activity$/.test(to);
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
    onSaved(op, result, next) {
      if (op.command === "receipts" && result.command === "receipts" && next)
        experience.observe(next, result.id);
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
  // Reveal a newly saved or unresolved action once, without stealing keyboard
  // focus or pulling a reader back to the top on each background refresh.
  const recoverKey = sync.busy ? "" : (uncertain?.key ?? queued?.key);
  useEffect(() => {
    if (!recoverKey) return;
    document
      .querySelector(
        "dialog[open]:last-of-type .notices .notice, .broadcast .notices .notice",
      )
      ?.scrollIntoView({ block: "nearest" });
  }, [recoverKey]);
  const [draftId, trackDraft] = useState<string>();
  useEffect(() => {
    if (screen !== "board") trackDraft(undefined);
  }, [screen]);
  const all = useMemo(() => tasks(b), [b]),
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
  const recovering = !!(
    queued ||
    uncertain ||
    sync.busy ||
    sync.recovering ||
    draftId
  );
  const blocked = !!(detail || modal);
  const experience = useExperience(
    b,
    online,
    path,
    blocked,
    recovering,
    modal === "settings",
  );
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (blocked) return;
      if (experience.intro) {
        if (e.key === "Escape") experience.enter();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        open("launcher");
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [blocked, experience.intro]);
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
      inspect={inspect}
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
  const eligible = all.filter((t) => !t.m);
  const index = Math.max(
    0,
    eligible.findIndex((t) => t.id === selection),
  );
  const suggestion = eligible[index];
  const next = decisions(b, all)[0];
  const last = all.find((t) => t.m?.id === experience.finish.id);
  const arrival =
    live.find((t) => t.m?.state === "DELIVERY_REPORTED") ?? live[0];
  const summary = totals(b);
  const first = sortedNeeds(b).find((n) =>
    eligible.some((t) => t.n.id === n.id),
  );
  const selectedLot =
    kind === "lot" ? b.lots.find((l) => l.id === id) : undefined;
  const place =
    kind === "need"
      ? b.needs.find((n) => n.id === id)?.receivingSiteId
      : kind === "location"
        ? id
        : selectedLot?.collectionPointId;
  const incident =
    kind === "incident" ? b.incidents?.find((i) => i.id === id) : undefined;
  const chosen =
    modal === "match"
      ? picked
      : kind === "mission" || incident
        ? all.find((t) => t.id === (incident?.missionId ?? id))
        : selectedLot
          ? eligible.find((t) => t.l.id === selectedLot.id)
          : place
            ? all.find(
                (t) =>
                  (t.from.id === place || t.to.id === place) &&
                  (!t.m || active(t.m)),
              )
            : vol
              ? mine || suggestion || ownLast
              : receiving
                ? (arrival ?? last)
                : (all.find((t) => t.id === next?.id) ?? live[0] ?? last);
  const projection = projectBoard(b, {
    ...inspection,
    highlight,
    task: chosen,
    place: place ?? (receiving && !chosen ? b.session.siteIds[0] : undefined),
    knot: incident?.id,
    zoom: !!(vol || receiving || kind === "mission" || modal === "match"),
    finalStitch: experience.finish.count,
    pending: !!sync.busy,
    queued:
      !!queued &&
      queued.path === "missions/" + chosen?.id + "/delivery-reports",
    uncertain: !!uncertain,
  });
  projection.scene.receiptTarget =
    !!chosen?.m && chosen.id === experience.finish.id;
  const follow = (to: string) => {
    if (to === "match") {
      if (chosen) choose(chosen);
    } else go(to);
  };
  const move = (n: number) =>
    select(eligible[(index + n + eligible.length) % eligible.length].id);
  function focusCopy() {
    if (vol && !mine)
      return (
        <>
          <div className="overline">Available pickups</div>
          <h1>{suggestion ? "Choose a bundle" : "No open pickups"}</h1>
          {suggestion ? (
            <>
              <p>Matches share stock. Only a claim reserves blankets.</p>
              <Match t={suggestion} choose={choose} />
              <div className="row sequence">
                <button aria-label="Previous match" onClick={() => move(-1)}>
                  <ArrowLeft />
                </button>
                <span>
                  {index + 1} / {eligible.length}
                </span>
                <button aria-label="Next match" onClick={() => move(1)}>
                  <ArrowRight />
                </button>
                <button onClick={() => open("matches")}>All matches</button>
              </div>
            </>
          ) : (
            <p>Check back when the drive has matching stock.</p>
          )}
        </>
      );
    if (mine)
      return (
        <section className="mission-page">
          <h1>My mission</h1>
          {thread(mine, true)}
        </section>
      );
    if (receiving) {
      const t = arrival ?? last;
      return (
        <>
          <div className="overline">
            Receiving desk ·{" "}
            {b.session.siteIds.map((id) => showName(b, id)).join(" · ")}
          </div>
          <h1>{t ? blankets(t.q) : "Ready to receive"}</h1>
          {t && t.m ? (
            <>
              <p>
                {stages[t.m.state]} · {t.to.name}
                <br />
                {t.m.receiptConfirmedAt
                  ? stamp(t.m.receiptConfirmedAt) + " IST · #" + short(t.id)
                  : "Volunteer · " + t.m.volunteerName}
              </p>
              <button className="linen" onClick={() => go("mission/" + t.id)}>
                {t === last ? "View receipt" : "Review arrival"}
                <ArrowRight />
              </button>
            </>
          ) : (
            <>
              <p>No incoming handoffs. Check requests and receiving windows.</p>
              <button className="linen" onClick={() => go("needs")}>
                Review needs <ArrowRight />
              </button>
            </>
          )}
        </>
      );
    }
    return (
      <>
        <div className="overline">
          {preview ? "Read only · Fictional drive" : "Winter campaign · Delhi"}
        </div>
        <h1>Delhi winter drive</h1>
        {next ? (
          <>
            <p>
              {next.title}
              <br />
              {next.description}
            </p>
            <button className="linen" onClick={() => go(next.route)}>
              {next.action}
              <ArrowRight />
            </button>
          </>
        ) : (
          <>
            <p>
              {summary.requested} blankets requested.
              <br />
              {summary.ready} ready for collection.
            </p>
            <button
              className="linen"
              onClick={() => go(first ? "need/" + first.id : "needs")}
            >
              {first
                ? "Review " + showName(b, first.receivingSiteId)
                : "Review needs"}
              <ArrowRight />
            </button>
          </>
        )}
      </>
    );
  }

  const handoffs = (list: Task[]) =>
    list.length ? (
      <StableList
        className="strand-list"
        items={list}
        render={(t) => <CustodyStrand key={t.id} go={go} b={b} t={t} />}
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
          This view is unavailable to this account. Use Find or act to return to
          the drive.
        </Empty>
      );
    if (vol)
      return ownLast && !mine ? (
        <section className="stack">
          <h2>Last handoff</h2>
          <CustodyStrand t={ownLast} b={b} go={go} />
        </section>
      ) : null;
    if (receiving)
      return (
        <section className="stack">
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
          <StableList
            items={sortedNeeds(b).filter((n) =>
              contains(term, n.id, showName(b, n.receivingSiteId)),
            )}
            render={(n) => <Coverage key={n.id} b={b} n={n} go={go} />}
          />
          {!b.needs.length && (
            <button className="text" onClick={() => editor("need")}>
              Record a request
            </button>
          )}
        </section>
      );
    return (
      <Register
        {...props}
        online={online}
        choose={choose}
        create={() => editor("need")}
      />
    );
  }
  const titles: Record<string, string> = {
    lot: "Inspected stock",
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
    if (selectedLot && (coord || preview))
      return (
        <section className="stack">
          <LotFold
            b={b}
            l={selectedLot}
            correct={() => editor("adjust", selectedLot)}
          />
          <h3>Possible matches</h3>
          {eligible.some((t) => t.l.id === id) ? (
            eligible
              .filter((t) => t.l.id === id)
              .map((t) => <Match key={t.id} t={t} choose={choose} />)
          ) : (
            <p>No matching requests right now.</p>
          )}
        </section>
      );
    if (kind === "location" && (coord || preview))
      return (
        <LocationDetail {...props} id={id} record={() => editor("stock")} />
      );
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
    modal === "launcher"
      ? "Find or act"
      : modal === "matches"
        ? "All matches"
        : modal === "settings"
          ? "Experience settings"
          : modal === "match"
            ? "Review match"
            : modal === "logout"
              ? "Sign out"
              : modal === "adjust"
                ? "Correct available stock"
                : editing
                  ? "Amend need"
                  : "Record " + modal;
  return (
    <div className="atlas">
      <main>
        <ExperienceShell
          e={experience}
          b={b}
          online={online}
          refresh={() => void refresh()}
          blocked={blocked}
          compact={screen !== "board" && !detail}
          home={() => go("board")}
          choose={follow}
          projection={projection}
          highlight={light}
          settings={() => open("settings")}
          launcher={() => open("launcher")}
          logout={() => open("logout")}
          notice={!blocked && notice}
          attention={
            coord &&
            (openCount ? (
              <button className="attention" onClick={() => go("exceptions")}>
                {openCount} open incident{openCount === 1 ? "" : "s"}
                <ArrowUpRight />
              </button>
            ) : next ? (
              <button className="attention" onClick={() => go(next.route)}>
                {next.rank === 1 ? "Review destination" : next.title}
                <ArrowUpRight />
              </button>
            ) : null)
          }
        >
          {focusCopy()}
        </ExperienceShell>
        <div
          className="register"
          inert={experience.intro}
          aria-hidden={experience.intro || undefined}
        >
          {((vol && ownLast && !mine) || receiving || screen !== "board") && (
            <div aria-hidden="true" className="fold-edge branch-edge" />
          )}
          {screen !== "board" && screen !== "map" && (
            <div className="row spread wrap">
              <button className="text" onClick={() => go("board")}>
                <ArrowLeft />
                Back to drive
              </button>
              {filter}
            </div>
          )}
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
          {modal === "launcher" ? (
            <Launcher b={b} all={all} go={go} editor={editor} choose={choose} />
          ) : modal === "settings" ? (
            <Settings
              e={experience}
              replay={() => experience.replay(() => open(undefined))}
            />
          ) : modal === "matches" ? (
            <StableList
              items={eligible}
              render={(t) => <Match key={t.id} t={t} choose={choose} />}
            />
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
  <StrictMode>
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);
