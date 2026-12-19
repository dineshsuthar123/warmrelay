// Optional authoring tool. All its dependencies live outside the app workspace.
// Run from the repository root with the tools listed in docs/atlas-assets.md.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { gzipSync } from "node:zlib";

const work = resolve(".local/atlas-assets");
const output = resolve("apps/web/experience/art/loom.glb");
const windows = process.platform === "win32";
const python = windows ? ["py", "-3.11"] : ["python3.11"];
const study = process.argv.includes("--study") ? ["--study"] : [];
execFileSync(python[0], [...python.slice(1), "scripts/atlas-assets/loom.py", ...study], {
  env: { ...process.env, PYTHONPATH: resolve(work, "py") },
  stdio: "inherit",
});

const cli = resolve(work, "node_modules/@gltf-transform/cli/bin/cli.js");
function transform(...args) {
  return execFileSync(process.execPath, [cli, ...args], { cwd: work });
}

// Normal deltas can exceed ±1 in a fold. Never compress them into a signed
// normalized range. The weave also depends on UVs repeating outside [0, 1].
transform("quantize", "loom.glb", "positions.glb", "--pattern", "POSITION");
transform("quantize", "positions.glb", "candidate.glb", "--pattern", "COLOR_*");
for (const command of ["inspect", "validate"]) {
  const report = transform(command, "candidate.glb");
  writeFileSync(resolve(work, command + ".txt"), report);
  if (command === "validate") assert.match(report.toString(), /No errors found/);
}

const artifact = resolve(work, "candidate.glb");
const data = readFileSync(artifact);
const gltf = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString());
for (const name of ["Terrain", "Hall", "Depot", "Bundle", "District", "Grove"]) {
  assert.ok(gltf.nodes.some(node => node.name === name && node.children?.length), name);
}
for (const [name, keys] of [["Loom", ["Fold", "Crest"]], ["BundleCloth", ["Open"]]]) {
  const mesh = gltf.meshes.find(item => item.name === name);
  assert.deepEqual(mesh?.extras?.targetNames, keys);
  for (const target of mesh.primitives[0].targets) {
    assert.equal(gltf.accessors[target.NORMAL].componentType, 5126, "Expected float normals");
  }
}
assert.ok(gltf.images.every(image => image.bufferView !== undefined), "External image");
const triangles = gltf.meshes.reduce((count, mesh) =>
  count + gltf.accessors[mesh.primitives[0].indices].count / 3, 0);
console.log({
  triangles,
  raw: data.length,
  gzip: gzipSync(data).length,
  sha256: createHash("sha256").update(data).digest("hex"),
});
if (process.argv.includes("--publish")) copyFileSync(artifact, output);
if (process.argv.includes("--check")) assert.ok(data.equals(readFileSync(output)), "GLB mismatch");
