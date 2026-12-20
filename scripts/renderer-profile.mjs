// Standalone diagnostic, separate from the production arrival trace.
// node scripts/renderer-profile.mjs a4516ab .local/start.json --materials
// node scripts/renderer-profile.mjs HEAD .local/end.json --adaptive
// Read the actual Studio, weave and GLB at one revision without a checkout.
// Use the same installed dependencies for both runs.
import { chromium } from "@playwright/test";
import { build } from "esbuild";
import { writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { cpus } from "node:os";
import assert from "node:assert/strict";
const [, , revision, output, ...flags] = process.argv;
assert(
  revision && output?.endsWith(".json"),
  "Supply a Git revision and a JSON output path.",
);
const source = execFileSync(
  "git",
  ["rev-parse", "--verify", "--end-of-options", revision + "^{commit}"],
  { encoding: "utf8" },
).trim();
const read = (path) =>
  execFileSync("git", ["show", source + ":apps/web/experience/" + path], {
    maxBuffer: 8 * 1024 * 1024,
  });
const model = read("art/loom.glb");
const gltf = JSON.parse(
  model.subarray(20, 20 + model.readUInt32LE(12)).toString(),
);
const bytes = {
  total: model.length,
  images: 0,
  indices: 0,
  morphs: 0,
  vertices: 0,
};
const targets = new Set(
  gltf.meshes.flatMap((m) =>
    m.primitives.flatMap((p) =>
      (p.targets ?? []).flatMap((t) =>
        Object.values(t).map((i) => gltf.accessors[i].bufferView),
      ),
    ),
  ),
);
gltf.bufferViews.forEach((v, i) => {
  const key = targets.has(i)
    ? "morphs"
    : v.target === 34963
      ? "indices"
      : v.target === 34962
        ? "vertices"
        : "images";
  bytes[key] += v.byteLength;
});
const compiled = await build({
  stdin: {
    contents: `
    import { Studio } from "./studio";
    import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
    import { Scene, WebGLRenderer, PerspectiveCamera, ACESFilmicToneMapping, MeshBasicMaterial, MeshLambertMaterial } from "three";
    globalThis.lib={Studio, GLTFLoader, Scene, WebGLRenderer, PerspectiveCamera, ACESFilmicToneMapping, MeshBasicMaterial, MeshLambertMaterial};
  `,
    resolveDir: process.cwd(),
  },
  plugins: [
    {
      name: "revision",
      setup(b) {
        b.onResolve({ filter: /^\.\/(studio|weave)$/ }, ({ path }) => ({
          path: path.slice(2),
          namespace: "revision",
        }));
        b.onLoad({ filter: /.*/, namespace: "revision" }, ({ path }) => ({
          contents: read("render/" + path + ".ts"),
          loader: "ts",
          resolveDir: process.cwd(),
        }));
      },
    },
  ],
  bundle: true,
  write: false,
  minify: true,
});
const variants = ["native", "cap"];
if (flags.includes("--adaptive")) variants.push("adaptive");
if (flags.includes("--materials"))
  variants.push("unlit", "lambert", "matte", "smooth");

async function sample({ model, variants }) {
  const {
    Studio,
    GLTFLoader,
    Scene,
    WebGLRenderer,
    PerspectiveCamera,
    ACESFilmicToneMapping,
    MeshBasicMaterial,
    MeshLambertMaterial,
  } = lib;
  const gl = new WebGLRenderer({
    antialias: true,
    alpha: true,
    powerPreference: "high-performance",
  });
  gl.toneMapping = ACESFilmicToneMapping;
  gl.toneMappingExposure = 1.03;
  gl.setClearColor(0x111923, 0);
  const ctx = gl.getContext(),
    ext = ctx.getExtension("WEBGL_debug_renderer_info");
  const gpu = ext && ctx.getParameter(ext.UNMASKED_RENDERER_WEBGL);
  const camera = new PerspectiveCamera(32, 1440 / 810, 0.01, 160);
  const data = Uint8Array.from(atob(model), (x) => x.charCodeAt(0)).buffer;
  const { scene: art } = await new GLTFLoader().parseAsync(data, "");
  const pixel = new Uint8Array(4);
  let bytes = 0,
    uploads = 0;
  const sub = ctx.bufferSubData.bind(ctx);
  ctx.bufferSubData = (target, offset, src, ...rest) => {
    bytes += rest[1] ? rest[1] * src.BYTES_PER_ELEMENT : src.byteLength;
    uploads++;
    return sub(target, offset, src, ...rest);
  };
  // Synthetic visual states, never sent to the app. No actor or ledger is created.
  const phases = {
    macro: 0.8,
    city: 8.52,
    handoff: 11.35,
    arrival: 14.38,
    site: 16,
    fork: 16,
    receipt: 16,
  };
  const results = [];
  for (const variant of variants) {
    const scene = new Scene(),
      dpr = variant === "native" ? 1 : 0.65;
    gl.setPixelRatio(dpr);
    gl.setSize(1440, 810, false);
    const state = {
      slots: ["Site0", "Site1", "Site2", "Depot0", "Depot1"],
      state: "idle",
      finalStitch: 0,
      queued: false,
      uncertain: false,
      pending: false,
    };
    const props = {
      scene: state,
      clock: { time: 0, pulse: 0, angle: 0 },
      quality: "rich",
      intro: true,
      paused: false,
      blocked: false,
      onAnchor: () => {},
    };
    const s = new Studio(art, props);
    scene.add(s.world);
    // Exploratory substitutions apply only to the dyed mesh, not to yarn,
    // windows or the live application. Hold geometry, camera and DPR fixed.
    if (["unlit", "lambert", "smooth", "matte"].includes(variant))
      s.world.traverse((m) => {
        const mat = m.material;
        if (!mat?.isMeshStandardMaterial || !mat.map) return;
        const params = {
          map: mat.map,
          color: mat.color,
          vertexColors: mat.vertexColors,
          side: mat.side,
        };
        if (variant === "unlit") m.material = new MeshBasicMaterial(params);
        if (variant === "lambert")
          m.material = new MeshLambertMaterial({
            ...params,
            normalMap: mat.normalMap,
            normalScale: mat.normalScale,
          });
        if (variant === "matte") m.material = new MeshLambertMaterial(params);
        if (variant === "smooth") {
          m.material = mat.clone();
          m.material.normalMap = null;
        }
      });
    const frame = (t) => {
      props.clock.time = t;
      s.frame(props, camera, 1440, 810, 1 / 60, variant === "adaptive");
    };
    const draw = () => {
      gl.render(scene, camera);
      // Deliberate synchronization for this experiment only. The measured
      // interval includes JS submission, rendering and the blocking read.
      ctx.readPixels(1, 1, 1, 1, ctx.RGBA, ctx.UNSIGNED_BYTE, pixel);
    };
    for (const [phase, t] of Object.entries(phases)) {
      props.intro = t < 16;
      if (phase === "site") state.focus = "Site1";
      if (phase === "fork") {
        state.slots.push("Bundle");
        Object.assign(state, {
          state: "IN_TRANSIT",
          from: "Depot0",
          accepted: "Site1",
          proposed: "Site2",
          focus: "Bundle",
          highlight: "Site2",
        });
        props.clock.cut = 1;
      }
      if (phase === "receipt")
        Object.assign(state, {
          proposed: undefined,
          highlight: undefined,
          focus: "Site1",
          state: "DELIVERED",
          finalStitch: 1,
          receiptTarget: true,
        });
      // One untimed draw to create programs and buffers before counting
      // incremental geometry work. The receipt samples start mid-stitch.
      frame(t);
      draw();
      if (phase === "receipt") for (let i = 0; i < 26; i++) frame(t);
      bytes = uploads = 0;
      const renderReadbackMs = [],
        studioMs = [];
      for (let i = 0; i < 7; i++) {
        const a = performance.now();
        frame(t < 16 ? t + (i + 1) / 60 : t);
        const c = performance.now();
        draw();
        renderReadbackMs.push(+(performance.now() - c).toFixed(2));
        studioMs.push(+(c - a).toFixed(2));
      }
      if (ctx.getError() !== ctx.NO_ERROR || ctx.isContextLost())
        throw Error("Invalid graphics sample");
      const { calls, triangles } = gl.info.render;
      const medianMs = [...renderReadbackMs].sort((a, b) => a - b)[3];
      results.push({
        phase,
        variant,
        dpr,
        calls,
        triangles,
        uploads,
        bytes,
        medianMs,
        renderReadbackMs,
        studioMs,
      });
    }
  }
  gl.dispose();
  return { gpu, phases, results };
}
const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  await page.addScriptTag({ content: compiled.outputFiles[0].text });
  const result = await page.evaluate(sample, {
    model: model.toString("base64"),
    variants,
  });
  const report = {
    source,
    browser: browser.version(),
    platform: process.platform,
    cpu: cpus()[0].model,
    canvas: [1440, 810],
    quality: "rich",
    bytes,
    ...result,
  };
  writeFileSync(output, JSON.stringify(report, null, 2) + "\n");
  console.table(
    result.results.map(({ studioMs, renderReadbackMs, ...row }) => row),
  );
} finally {
  await browser.close();
}
