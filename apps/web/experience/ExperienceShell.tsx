import {
  Component,
  lazy,
  Suspense,
  useCallback,
  useLayoutEffect,
  useRef,
  type ReactNode,
} from "react";
import {
  ArrowRight,
  AudioLines,
  Pause,
  Play,
  SlidersHorizontal,
  VolumeOff,
  Wind,
  Search,
  RefreshCw,
  LogOut,
} from "lucide-react";
import type { Board } from "../../../packages/contracts";
import { time } from "../ui";
import { prepareLoom } from "./loom";
import { Still } from "./Still";
import { login } from "../data";
import type { Experience } from "./useExperience";
import type { SceneProps, Slot } from "./model";
import type { projectBoard } from "./projectBoard";
const RelayScene = lazy(() => import("./RelayScene"));

class ArtBoundary extends Component<{
  children: ReactNode;
  fail: (reason: string) => void;
}> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.fail("3D unavailable. All actions are available here.");
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}
function Sound({ e }: { e: Experience }) {
  return (
    <button
      aria-label={e.sound ? "Sound on" : "Sound off"}
      aria-pressed={e.sound}
      onClick={e.toggleSound}
    >
      {e.sound ? <AudioLines /> : <VolumeOff />}
      <span>{e.sound ? "Sound on" : "Sound off"}</span>
    </button>
  );
}
export function Settings({ e, replay }: { e: Experience; replay: () => void }) {
  return (
    <div className="stack">
      <p>Choose how to explore the blanket. Flat keeps the objects still.</p>
      <div className="row wrap">
        {(["rich", "balanced", "flat"] as const).map((q) => (
          <button
            className={e.quality === q ? "primary" : "secondary"}
            key={q}
            aria-pressed={q === e.quality}
            onClick={() => e.chooseQuality(q)}
          >
            {q[0].toUpperCase() + q.slice(1)}
          </button>
        ))}
      </div>
      {e.reason && <p role="status">{e.reason}</p>}
      <button className="secondary" disabled={!!e.unavailable} onClick={replay}>
        <Play />
        Replay intro
      </button>
      {(e.unavailable || e.manualError) && (
        <p role="status">{e.unavailable || e.manualError}</p>
      )}
      <p>
        This is a fictional schematic. A bundle represents a handoff. The thread
        shows custody, without tracking anyone’s location.
      </p>
    </div>
  );
}
function Intro({ e }: { e: Experience }) {
  const copy = [
    ["Keep warmth moving.", "From a blanket offered to a handoff confirmed."],
    ["One thread.", "Follow a blanket from collection to receipt."],
    [
      "A city in the weave.",
      "Collection points supply shared stock. Receiving sites tell us what’s needed.",
    ],
    ["Available.", "A volunteer can claim the bundle."],
    ["Collected.", "The volunteer holds the blankets."],
    ["Awaiting receipt.", "The receiving team still needs to confirm."],
    ["Delhi winter drive", "Choose a place or follow a bundle."],
  ][e.shot];
  return (
    <>
      <div className="mast intro-head">
        <span className="wordmark">WarmRelay</span>
        <div className="utilities">
          <Sound e={e} />
          {e.status !== "flat" && (
            <button
              aria-label={e.paused ? "Resume motion" : "Pause motion"}
              onClick={() => e.pause(!e.paused)}
            >
              {e.paused ? <Play /> : <Pause />}
              <span>{e.paused ? "Resume" : "Pause motion"}</span>
            </button>
          )}
          <button className="skip-intro" onClick={e.enter}>
            Skip intro <ArrowRight />
          </button>
        </div>
      </div>
      <div className="film-text">
        <div className="shot-copy" key={e.shot}>
          {e.shot >= 3 && e.shot <= 5 && (
            <div className="overline">Illustration · A handoff</div>
          )}
          <h1>
            {!e.shot ? (
              <>
                Keep
                <br />
                warmth
                <br />
                moving.
              </>
            ) : (
              copy[0]
            )}
          </h1>
          <p>{copy[1]}</p>
        </div>
        <button className="linen" onClick={e.enter}>
          Enter drive <ArrowRight />
        </button>
      </div>
      <div className="film-foot">
        <button onClick={e.pulse}>
          <Wind />
          {e.status === "flat"
            ? "Next still"
            : e.shot < 2
              ? "Touch the weave"
              : "Shift view"}
        </button>
        <span>
          {e.status === "loading"
            ? "Loading textile scene…"
            : e.paused
              ? "Paused"
              : e.shot === 0
                ? "01 / 05"
                : e.shot === 1
                  ? "02 / 05"
                  : e.shot === 2
                    ? "03 / 05"
                    : e.shot === 6
                      ? "05 / 05"
                      : "04 / 05"}
        </span>
      </div>
      <div className="film-progress" />
    </>
  );
}
type Props = {
  e: Experience;
  b: Board;
  online: boolean;
  refresh: () => void;
  blocked: boolean;
  compact: boolean;
  settings: () => void;
  launcher: () => void;
  logout: () => void;
  home: () => void;
  choose: (path: string) => void;
  highlight: (s?: Slot) => void;
  projection: ReturnType<typeof projectBoard>;
  children: ReactNode;
  notice: ReactNode;
  attention?: ReactNode;
};
export function ExperienceShell({
  e,
  b,
  online,
  blocked,
  settings,
  launcher,
  logout,
  home,
  choose,
  highlight,
  refresh,
  projection,
  children,
  notice,
  compact,
  attention,
}: Props) {
  const { anchors, scene, grouped } = projection;
  const { quality } = e;
  const showScene = !e.deferred && quality !== "flat";
  useLayoutEffect(() => {
    if (showScene) return prepareLoom();
  }, [showScene]);
  useLayoutEffect(() => {
    const stage = e.root.current;
    if (!stage || !e.intro) return;
    const world = stage.querySelector<HTMLElement>(".world")!;
    const reel = stage.querySelector<HTMLElement>(".reel")!;
    function align() {
      stage!.style.setProperty(
        "--rise",
        Math.max(0, reel.clientHeight - world.offsetTop - world.offsetHeight) +
          "px",
      );
    }
    align();
    const resize = new ResizeObserver(align);
    for (const el of [
      world,
      reel,
      ...stage.querySelectorAll(".mast,.signal,.broadcast"),
    ])
      resize.observe(el);
    return () => {
      resize.disconnect();
      stage.style.removeProperty("--rise");
    };
  }, [e.intro]);
  const select = useRef((key: string) => {});
  const labels = useRef(new Map<string, HTMLElement>());
  useLayoutEffect(() => {
    select.current = (key) => {
      if (e.intro || blocked || compact) return;
      const a = anchors.find((a) => a.slot === key);
      if (a) choose(a.path);
    };
  });
  const onChoose = useCallback((key: string) => select.current(key), []);
  const onMetrics = useCallback<SceneProps["onMetrics"]>(
    (data) =>
      e.root.current?.setAttribute("data-metrics", JSON.stringify(data)),
    [],
  );
  const onAnchor = useCallback<SceneProps["onAnchor"]>((key, x, y, visible) => {
    const label = labels.current.get(key);
    if (!label || !visible) return;
    label.style.setProperty("--x", 100 * x + "%");
    label.style.setProperty("--y", 100 * y + "%");
  }, []);
  const { role, name } = b.session,
    preview = role === "public";
  return (
    <div
      ref={e.root}
      className={
        "atlas-stage" +
        (e.intro ? " film" : "") +
        (compact && !e.intro ? " compact" : "")
      }
      data-entry={e.entry}
      data-deferred={e.deferred || undefined}
      data-phase={e.phase}
      data-shot={e.shot}
      data-graphics={e.status}
      data-final-stitch={e.finish.count}
    >
      <div
        className="world"
        data-focused={!!scene.focus}
        data-blocked={blocked}
      >
        <div className="art" aria-hidden="true">
          {e.status !== "ready" && !e.intro && <Still scene={scene} />}
          {showScene && (
            <ArtBoundary fail={e.onFailure}>
              <Suspense fallback={null}>
                <RelayScene
                  quality={quality}
                  intro={e.intro}
                  paused={e.paused || e.hidden}
                  blocked={blocked || compact}
                  clock={e.clock}
                  scene={scene}
                  onReady={e.onReady}
                  onFailure={e.onFailure}
                  onAnchor={onAnchor}
                  onChoose={onChoose}
                  onMetrics={onMetrics}
                />
              </Suspense>
            </ArtBoundary>
          )}
        </div>
      </div>
      {e.intro && (
        <div className="reel">
          <Intro e={e} />
        </div>
      )}
      <header
        inert={e.intro}
        aria-hidden={e.intro || undefined}
        className="mast"
      >
        <button
          className="wordmark"
          aria-label="WarmRelay drive overview"
          onClick={home}
        >
          WarmRelay
        </button>
        <div className="identity-atlas">
          {preview ? "Public preview" : name + " · " + role}
        </div>
        <div className="utilities">
          <button
            aria-label="Experience settings"
            title="Experience settings"
            onClick={settings}
          >
            <SlidersHorizontal />
          </button>
          {preview ? (
            <button onClick={login}>Sign in</button>
          ) : (
            <button aria-label="Sign out" title="Sign out" onClick={logout}>
              <LogOut />
            </button>
          )}
          <button aria-label="Find or act" className="linen" onClick={launcher}>
            <Search />
            Find or act
          </button>
        </div>
      </header>
      <div
        inert={e.intro}
        aria-hidden={e.intro || undefined}
        className="signal"
      >
        <span>
          {online ? "Synced" : "Last sync"} {time(b.now)} IST
        </span>
        <button aria-label="Refresh drive" onClick={refresh}>
          <RefreshCw />
        </button>
        {attention}
      </div>
      <div
        inert={e.intro}
        aria-hidden={e.intro || undefined}
        className="broadcast"
      >
        {notice}
      </div>
      <div
        inert={e.intro}
        aria-hidden={e.intro || undefined}
        className="atlas-labels"
        hidden={compact}
      >
        {anchors.map((a) => (
          <button
            key={a.slot}
            data-slot={a.slot}
            className="atlas-anchor"
            ref={(node) => {
              if (node) labels.current.set(a.slot, node);
              else labels.current.delete(a.slot);
            }}
            title={a.label}
            onFocus={() => highlight(a.slot)}
            onBlur={() => highlight()}
            onPointerEnter={() => highlight(a.slot)}
            onPointerLeave={() => highlight()}
            onClick={() => choose(a.path)}
          >
            <b>{a.title}</b> <small>{a.caption}</small>
            {a.slot.startsWith("Depot") && (
              <span className="sr-only"> Collection point</span>
            )}
          </button>
        ))}
      </div>
      <div
        inert={e.intro}
        aria-hidden={e.intro || undefined}
        className="work-copy"
        hidden={compact}
      >
        {children}
        {(preview || role === "coordinator") && (
          <>
            <button
              className="watch-opening"
              disabled={!!e.unavailable}
              onClick={() => e.replay()}
            >
              <Play aria-hidden="true" fill="currentColor" />
              {e.quality === "flat"
                ? "View the opening story"
                : "Watch the opening · 16s"}
            </button>
            {(e.unavailable || e.manualError) && !blocked && (
              <small className="opening-help" role="status">
                {e.unavailable || e.manualError}
              </small>
            )}
          </>
        )}
      </div>
      <div
        inert={e.intro}
        aria-hidden={e.intro || undefined}
        className="study-tools"
        hidden={compact}
      >
        <span>
          {grouped
            ? "Selected places · Search for all"
            : "Fictional drive · Schematic"}
        </span>
        <div className="utilities">
          <Sound e={e} />
          {e.status === "ready" && (
            <button onClick={e.pulse}>
              <Wind />
              Shift view
            </button>
          )}
          {e.status === "loading" && <span>Loading scene…</span>}
        </div>
      </div>
    </div>
  );
}
