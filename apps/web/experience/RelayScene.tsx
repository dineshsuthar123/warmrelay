import { memo, useLayoutEffect, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { PerspectiveCamera, ACESFilmicToneMapping } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { Studio, disposeModels } from "./render/studio";
import type { SceneProps } from "./model";

import { loom } from "./loom";

function Runtime(props: SceneProps & { reduceOnce: (cap: number) => void }) {
  const state = useRef(props);
  const onscreen = useRef(true);
  const { gl, scene, camera, invalidate } = useThree();
  const studio = useRef<Studio | null>(null);
  const samples = useRef({
    frames: 0,
    last: 0,
    count: 0,
    total: 0,
    reduced: false,
    slow: 0,
    ready: false,
    active: false,
    failed: false,
  });
  useLayoutEffect(() => {
    state.current = props;
    props.clock.wake = () => {
      if (!document.hidden) invalidate();
    };
    invalidate();
    return () => {
      delete props.clock.wake;
    };
  }, [props, invalidate]);

  useLayoutEffect(() => {
    const canvas = gl.domElement;
    // Suppress decorative draw work below the hero. The first draw still
    // signals graphics readiness, even on a restored deep scroll position.
    const visibility = new IntersectionObserver(([entry]) => {
      onscreen.current = entry.isIntersecting;
      if (onscreen.current && !document.hidden) invalidate();
    });
    visibility.observe(canvas);
    const dt = samples.current;
    dt.failed = false;
    let dead = false;
    const view = camera as PerspectiveCamera;
    const lose = (e: Event) => {
      e.preventDefault();
      dt.failed = true;
      state.current.onFailure("Graphics context interrupted");
    };
    const ready = () => {
      if (!document.hidden) invalidate();
    };
    const normalized = (e: PointerEvent | MouseEvent) => {
      const r = canvas.getBoundingClientRect();
      return {
        x: ((e.clientX - r.left) / r.width) * 2 - 1,
        y: 1 - ((e.clientY - r.top) / r.height) * 2,
      };
    };
    const move = (e: PointerEvent) => {
      if (!studio.current || state.current.blocked || state.current.paused)
        return;
      const { x, y } = normalized(e);
      studio.current.move(x, y, e.type !== "pointerleave");
      invalidate();
    };
    const choose = (e: MouseEvent) => {
      if (!studio.current || state.current.blocked || state.current.intro)
        return;
      const { x, y } = normalized(e);
      const key = studio.current.pick(x, y, view);
      if (key) state.current.onChoose(key);
    };
    canvas.addEventListener("webglcontextlost", lose);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerdown", move);
    canvas.addEventListener("pointerleave", move);
    canvas.addEventListener("click", choose);
    document.addEventListener("visibilitychange", ready);
    gl.toneMapping = ACESFilmicToneMapping;
    gl.toneMappingExposure = 1.03;
    gl.setClearColor(0x111923, 0);
    const onShaderError = gl.debug.onShaderError;
    gl.debug.onShaderError = () => {
      if (!dt.failed) state.current.onFailure("Textile shader unavailable");
      dt.failed = true;
    };
    loom()
      .then(async (data) => {
        if (dead) return;
        performance.mark("loom-parse");
        const gltf = await new GLTFLoader().parseAsync(data, "");
        performance.mark("loom-parsed");
        if (dead) {
          disposeModels(gltf.scene);
          return;
        }
        studio.current = new Studio(gltf.scene, state.current);
        scene.add(studio.current.world);
        performance.mark("loom-scene");
        dt.ready = false;
        invalidate();
      })
      .catch(() => {
        if (!dead) state.current.onFailure("Textile asset unavailable");
      });
    return () => {
      dead = true;
      visibility.disconnect();
      gl.debug.onShaderError = onShaderError;
      canvas.removeEventListener("webglcontextlost", lose);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerdown", move);
      canvas.removeEventListener("pointerleave", move);
      canvas.removeEventListener("click", choose);
      document.removeEventListener("visibilitychange", ready);
      if (studio.current) {
        scene.remove(studio.current.world);
        studio.current.dispose();
        studio.current = null;
      }
    };
  }, [camera, gl, invalidate, scene]);
  useLayoutEffect(() => {
    const samplesNow = samples.current;
    samplesNow.reduced = false;
    samplesNow.slow = 0;
    samplesNow.total = samplesNow.count = 0;
    invalidate();
  }, [props.quality, invalidate]);

  useFrame(({ size }, dt) => {
    if (
      !studio.current ||
      samples.current.failed ||
      (!onscreen.current && samples.current.ready) ||
      document.hidden ||
      gl.getContext().isContextLost()
    )
      return;
    const { width: w, height: h } = size;
    const metrics = samples.current;
    const p = state.current;
    let active;
    // A render callback executes outside React's error boundary.
    try {
      active = studio.current.frame(
        p,
        camera as PerspectiveCamera,
        w,
        h,
        dt,
        metrics.reduced,
      );
      gl.render(scene, camera);
      // Opt-in local instrumentation. No identifiers or commands enter the trace.
      if (gl.domElement.hasAttribute("data-trace")) {
        const view = camera as PerspectiveCamera;
        gl.domElement.dispatchEvent(
          new CustomEvent("clothframe", {
            bubbles: true,
            detail: {
              t: p.clock.time,
              film: p.intro,
              angle: p.clock.angle,
              focus: p.scene.focus,
              size: [w, h],
              pose: [
                ...camera.position.toArray(),
                ...camera.quaternion.toArray(),
                view.fov,
                view.view?.offsetX,
                view.view?.offsetY,
              ],
              exposure: gl.toneMappingExposure,
              dpr: gl.getPixelRatio(),
              adaptive: metrics.reduced,
              calls: gl.info.render.calls,
              triangles: gl.info.render.triangles,
            },
          }),
        );
      }
    } catch {
      metrics.failed = true;
      p.onFailure("The scene could not be drawn");
      return;
    }
    if (metrics.failed) return;
    const now = performance.now();
    const elapsed = now - metrics.last;
    metrics.frames++;
    if (elapsed < 450 && active && metrics.active) {
      metrics.total += elapsed;
      metrics.count++;
    }
    metrics.last = now;
    // Decide early enough to lighten the macro shot. Keep the last pullback
    // and the first home frame on exactly the same material and resolution.
    if (p.intro && p.clock.time >= 12) metrics.slow = 0;
    const windowComplete = metrics.total > 720;
    if (!metrics.ready || windowComplete || (metrics.active && !active)) {
      const fps =
        metrics.total > 0 ? (1000 * metrics.count) / metrics.total : 0;
      // A short shader compilation spike should not decide quality.
      // Downgrade once per user tier choice. Only an explicit reset promotes.
      if (
        windowComplete &&
        metrics.count >= 3 &&
        fps < 26 &&
        (!p.intro || p.clock.time < 12) &&
        !metrics.reduced
      ) {
        metrics.slow++;
        if (metrics.slow >= 2) {
          const cap = fps < 14 ? 0.65 : gl.getPixelRatio() <= 1 ? 0.8 : 1;
          if (cap < gl.getPixelRatio()) p.reduceOnce(cap);
          metrics.reduced = true;
        }
      } else metrics.slow = 0;
      p.onMetrics({
        tier: metrics.reduced ? "adaptive" : p.quality,
        drawCalls: gl.info.render.calls,
        triangles: gl.info.render.triangles,
        textures: gl.info.memory.textures,
        geometries: gl.info.memory.geometries,
        pixelRatio: gl.getPixelRatio(),
        fps: Math.round(fps * 10) / 10,
        samples: metrics.count,
        frames: metrics.frames,
      });
      metrics.count = metrics.total = 0;
      if (!metrics.ready) {
        metrics.ready = true;
        p.onReady();
      }
    }
    metrics.active = active;
    if (active) invalidate();
  }, 1);
  return null;
}

function RelayScene(props: SceneProps) {
  // Canvas reapplies its own DPR prop on updates. Keep the one-time quality
  // decision here so a board refresh cannot accidentally undo the reduction.
  const [cap, reduceOnce] = useState<number>();
  useLayoutEffect(() => reduceOnce(undefined), [props.quality]);
  return (
    <Canvas
      frameloop="demand"
      dpr={cap ?? (props.quality === "rich" ? [1, 1.5] : 1)}
      camera={{ fov: 32, near: 0.01, far: 160 }}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      aria-hidden="true"
    >
      <Runtime {...props} reduceOnce={reduceOnce} />
    </Canvas>
  );
}

// A five-second freshness poll rebuilds the anonymous projection even when
// nothing visible changed. Exclude no visual facts or callback changes.
export default memo(
  RelayScene,
  (a, b) =>
    a.clock === b.clock &&
    a.intro === b.intro &&
    a.paused === b.paused &&
    a.blocked === b.blocked &&
    a.quality === b.quality &&
    a.onReady === b.onReady &&
    a.onFailure === b.onFailure &&
    a.onAnchor === b.onAnchor &&
    a.onChoose === b.onChoose &&
    a.onMetrics === b.onMetrics &&
    JSON.stringify(a.scene) === JSON.stringify(b.scene),
);
