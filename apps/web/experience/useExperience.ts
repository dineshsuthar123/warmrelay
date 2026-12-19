import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { gsap } from "gsap";
import { useGSAP } from "@gsap/react";
import type { Board } from "../../../packages/contracts";
import { clearForIntroduction } from "../persistence";
import type { Clock } from "./model";
import { receiptEdge } from "./projectBoard";
gsap.registerPlugin(useGSAP);
const pref = "warmrelay:atlas:visited";
type Quality = "rich" | "balanced" | "flat";
function store(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* Controls always work in memory. */
  }
}
function initialQuality(): Quality {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return "flat";
  try {
    const q = localStorage.getItem("warmrelay:quality");
    if (q === "flat" || q === "balanced" || q === "rich") return q;
  } catch {
    /* Fall through. */
  }
  return matchMedia("(max-width: 740px)").matches ? "balanced" : "rich";
}
export function autoEntry(publicBoard: boolean, online: boolean) {
  if (
    !publicBoard ||
    !online ||
    location.hash ||
    location.search ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    return false;
  try {
    return (
      !localStorage.getItem(pref) &&
      localStorage.getItem("warmrelay:quality") !== "flat"
    );
  } catch {
    return false;
  }
}
export function useExperience(
  b: Board,
  online: boolean,
  path: string,
  blocked: boolean,
  recovering: boolean,
) {
  const [quality, setQuality] = useState(initialQuality);
  const [status, setStatus] = useState<"loading" | "ready" | "flat">(
    quality === "flat" ? "flat" : "loading",
  );
  const [reason, explain] = useState("");
  const [phase, setPhase] = useState<"intro" | "arriving" | "ready">("ready");
  const intro = phase !== "ready";
  const focusHome = useRef(false);
  const [shot, setShot] = useState(0),
    [paused, pause] = useState(false);
  const [hidden, hide] = useState(document.hidden);
  const initial = useRef(autoEntry(b.session.role === "public", online));
  const root = useRef<HTMLDivElement>(null),
    timeline = useRef<gsap.core.Timeline | null>(null);
  const clock = useRef<Clock>({ time: 16, pulse: 0, angle: 0 }).current;
  const [sound, mute] = useState(false);
  const audio = useRef<AudioContext | null>(null);
  const previous = useRef(b);
  const acknowledged = useRef(new Set<string>());
  const [finish, settle] = useState({ count: 0, id: "" });
  const canPlay =
    online &&
    !blocked &&
    !recovering &&
    !b.session.activeMissionId &&
    path === "board";
  // Never let a late preference lookup take over an interaction or deep link.
  useEffect(() => {
    if (!initial.current) return;
    let cancelled = false;
    const cancel = () => {
      cancelled = true;
    };
    window.addEventListener("pointerdown", cancel);
    window.addEventListener("keydown", cancel);
    window.addEventListener("scroll", cancel);
    void clearForIntroduction().then((clear) => {
      if (!initial.current || cancelled || !clear || !canPlay || location.hash)
        return;
      initial.current = false;
      store(pref, "1");
      clock.time = 0;
      setPhase("intro");
    });
    return () => {
      cancel();
      window.removeEventListener("pointerdown", cancel);
      window.removeEventListener("keydown", cancel);
      window.removeEventListener("scroll", cancel);
    };
  }, []);
  // Only an explicit bypass snaps the illustration. Natural playback reaches
  // the home pose while the clock and all the real controls are still mounted.
  const finishFilm = useCallback((skip: boolean) => {
    focusHome.current = skip && !!root.current?.querySelector(".reel :focus");
    initial.current = false;
    store(pref, "1");
    timeline.current?.pause();
    clock.time = 16;
    if (skip) clock.cut = (clock.cut ?? 0) + 1;
    root.current?.style.removeProperty("--film");
    clock.wake?.();
    setPhase("ready");
    setShot(0);
    pause(false);
  }, []);
  const enter = useCallback(() => finishFilm(true), [finishFilm]);
  useLayoutEffect(() => {
    if (!intro && focusHome.current) {
      focusHome.current = false;
      root.current
        ?.querySelector<HTMLElement>(".mast .wordmark")
        ?.focus({ preventScroll: true });
    }
  }, [intro]);
  useEffect(() => {
    if (!intro) return;
    const scroll = () => {
      if (!root.current?.matches(":focus-within") && window.scrollY > 80)
        enter();
    };
    window.addEventListener("scroll", scroll, { passive: true });
    return () => window.removeEventListener("scroll", scroll);
  }, [intro, enter]);
  function replay() {
    if (!online || recovering || b.session.activeMissionId || path !== "board")
      return;
    window.scrollTo(0, 0);
    store(pref, "1");
    root.current?.style.removeProperty("--film");
    clock.time = 0;
    setShot(0);
    pause(false);
    setPhase("intro");
  }
  useEffect(() => {
    if (
      intro &&
      ((!canPlay && !blocked) ||
        recovering ||
        !online ||
        path !== "board" ||
        b.session.activeMissionId)
    )
      enter();
  }, [intro, canPlay, recovering, online, path, b.session.activeMissionId]);
  const onFailure = useCallback(
    (message: string) => {
      explain(message);
      setStatus("flat");
      setQuality("flat");
      enter();
    },
    [enter],
  );
  const onReady = useCallback(() => setStatus("ready"), []);
  function chooseQuality(q: Quality) {
    store("warmrelay:quality", q);
    explain("");
    if (q === "flat") {
      enter();
      setStatus("flat");
    } else if (quality === "flat") setStatus("loading");
    setQuality(q);
  }
  useEffect(() => {
    if (status !== "loading") return;
    const timeout = setTimeout(
      () => onFailure("The 3D scene took too long to load."),
      15000,
    );
    return () => clearTimeout(timeout);
  }, [status]);
  useEffect(() => {
    const change = () => hide(document.hidden);
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const adapt = () => {
      if (reduced.matches) {
        enter();
        setQuality("flat");
        setStatus("flat");
      }
    };
    document.addEventListener("visibilitychange", change);
    reduced.addEventListener("change", adapt);
    return () => {
      document.removeEventListener("visibilitychange", change);
      reduced.removeEventListener("change", adapt);
    };
  }, []);
  useGSAP(
    () => {
      if (!intro || status !== "ready") return;
      clock.time = 0;
      // GSAP reverts tween targets on scope cleanup. Never let that rewind
      // the renderer's clock during the React → Fiber commit interval.
      const transport = { time: 0 };
      const tl = gsap.timeline({
        paused: true,
        onComplete: () => finishFilm(false),
      });
      const style = root.current!.style;
      const main = root.current!.parentElement!;
      // Drive only compositor properties. The actual, inert home always
      // participates in layout, including while changing orientation.
      const blend = (from: number, to: number) => {
        const u = Math.min(1, Math.max(0, (clock.time - from) / (to - from)));
        return u * u * (3 - 2 * u);
      };
      function reveal() {
        style.setProperty("--travel", String(1 - blend(12.95, 15.36)));
        style.setProperty("--leave", String(1 - blend(13.98, 14.96)));
        style.setProperty("--arrive", String(blend(14.7, 15.72)));
        main.style.setProperty("--reveal-cloth", String(blend(14.45, 15.6)));
      }
      reveal();
      timeline.current = tl;
      tl.to(
        transport,
        {
          time: 16,
          ease: "none",
          duration: 16,
          onUpdate: () => {
            // Context.revert can issue a final onUpdate(0) before Fiber
            // receives ready. Only replay may rewind the narrative.
            if (transport.time < clock.time) return;
            clock.time = transport.time;
            clock.wake?.();
            if (clock.time > 12.9) reveal();
            root.current?.style.setProperty("--film", String(clock.time / 16));
          },
        },
        0,
      );
      [0, 3.4, 6.3, 10, 11.1, 12.25, 13.65].forEach((at, i) =>
        tl.call(
          () => {
            setShot(i);
            if (i === 6) setPhase("arriving");
          },
          [],
          at,
        ),
      );
      return () => {
        tl.kill();
        main.style.removeProperty("--reveal-cloth");
        for (const name of ["--travel", "--leave", "--arrive", "--film"])
          style.removeProperty(name);
        timeline.current = null;
      };
    },
    { scope: root, dependencies: [intro, status], revertOnUpdate: true },
  );
  useGSAP(
    () => {
      if (!intro || status !== "ready") return;
      gsap.from(".shot-copy > *", {
        y: shot >= 3 ? 5 : 15,
        autoAlpha: shot >= 3 ? 0.84 : 0,
        stagger: 0.045,
        duration: shot >= 3 ? 0.23 : 0.42,
        ease: "power2.out",
      });
    },
    { scope: root, dependencies: [intro, shot, status], revertOnUpdate: true },
  );
  useEffect(() => {
    timeline.current?.paused(paused || hidden || blocked);
  }, [paused, hidden, blocked, intro, status]);
  useEffect(() => {
    if (!intro) {
      clock.time = 16;
      clock.wake?.();
    }
  }, [intro]);
  // Delivery needs a new, matching event and a visible state transition.
  // Seed from the current board on mount. Never infer a result from a click.
  function observe(board: Board, mission?: string) {
    const event = receiptEdge(previous.current, board);
    if (mission && mission !== event?.missionId) return;
    previous.current = board;
    if (event && !acknowledged.current.has(event.id)) {
      acknowledged.current.add(event.id);
      if (!hidden && !intro && (!recovering || mission))
        settle((last) => ({ count: last.count + 1, id: event.missionId! }));
    }
  }
  useEffect(() => {
    observe(b);
  }, [b]);
  useEffect(
    () => () => {
      void audio.current?.close();
    },
    [],
  );
  function tone(frequency: number) {
    const a = audio.current;
    if (!a || a.state === "closed") return;
    const osc = a.createOscillator(),
      gain = a.createGain(),
      t = a.currentTime;
    osc.frequency.value = frequency;
    osc.type = "sine";
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.05, t + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.15);
    osc.connect(gain).connect(a.destination);
    osc.start(t);
    osc.stop(t + 1.2);
  }
  function toggleSound() {
    try {
      if (!sound) {
        audio.current ??= new AudioContext();
        void audio.current.resume();
        tone(220);
      }
      mute(!sound);
    } catch {
      mute(false);
      explain("Audio unavailable.");
    }
  }
  useEffect(() => {
    if (!sound || hidden || paused) void audio.current?.suspend();
    else void audio.current?.resume();
  }, [hidden, paused, sound]);
  useEffect(() => {
    if (sound && !hidden && !paused)
      tone([196, 246.94, 293.66, 329.63, 392, 440, 293.66][shot]);
  }, [shot]);
  useEffect(() => {
    if (finish.count && sound && !hidden && !paused) tone(523.25);
  }, [finish.count]);
  function pulse() {
    if (intro && status === "flat") {
      if (shot === 6) enter();
      else setShot(shot === 0 ? 2 : 6);
      return;
    }
    clock.pulse++;
    clock.angle = clock.angle === 0 ? 1 : clock.angle === 1 ? -1 : 0;
    clock.wake?.();
    if (sound) tone(329.63);
  }
  return {
    observe,
    quality,
    status,
    reason,
    intro,
    phase,
    shot,
    clock,
    paused,
    hidden,
    root,
    onReady,
    onFailure,
    chooseQuality,
    enter,
    pause,
    replay,
    pulse,
    toggleSound,
    sound,
    finish,
  };
}
export type Experience = ReturnType<typeof useExperience>;
