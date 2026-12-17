import { build } from "esbuild";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { mkdir, readdir, writeFile } from "node:fs/promises";

const dir = fileURLToPath(new URL(".", import.meta.url));
for (const [bundle, entry] of [
  ["application", "api/lambda.ts"],
  ["maintenance", "maintenance/index.ts"],
]) {
  const result = await build({
    absWorkingDir: dir,
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node24",
    entryPoints: ["../services/" + entry],
    outfile: "dist/" + bundle + "/index.cjs",
    metafile: true,
    legalComments: "eof",
    minify: true,
    write: false,
  });
  if (
    Object.keys(result.metafile.inputs).some((name) =>
      /^(?:\.\.\/)?(?:scripts\/|services\/api\/local\.ts)/.test(name),
    )
  ) {
    throw Error("Local code entered Lambda bundle");
  }
  const destination = dir + "dist/" + bundle;
  await mkdir(destination, { recursive: true });
  for (const file of await readdir(destination, { withFileTypes: true })) {
    if (!file.isFile() || file.name !== "index.cjs")
      throw Error("Unexpected file in Lambda staging area " + destination);
  }
  await writeFile(result.outputFiles[0].path, result.outputFiles[0].contents);
  console.log(bundle, result.outputFiles[0].contents.length, "bytes");
}

// Exercise the packaged entry points before SAM copies them for deployment.
const { default: application } = await import("./dist/application/index.cjs");
const { default: maintenance } = await import("./dist/maintenance/index.cjs");
assert.equal(typeof maintenance.handler, "function");
const anonymous = await application.handler({
  requestContext: { requestId: "local-probe", http: { method: "GET" } },
  rawPath: "/api/v1/board",
  headers: { "x-role": "coordinator", "x-user": "coord" },
});
assert.equal(
  anonymous.statusCode,
  401,
  "Anonymous access must fail. Clear local endpoint settings before packaging.",
);
assert.equal(anonymous.headers["cache-control"], "private, no-store");
console.log(
  "Loaded both Lambda bundles. Private route rejected anonymous role headers.",
);
