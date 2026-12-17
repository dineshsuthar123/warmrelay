import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
const cwd = ".local/dynamo";
mkdirSync(cwd, { recursive: true });
function run(cmd, args) {
  const result = spawnSync(cmd, args, { cwd, stdio: "inherit" });
  if (result.status !== 0) throw Error("Could not run " + cmd);
}
if (!existsSync(cwd + "/DynamoDBLocal.jar")) {
  const windows = process.platform === "win32";
  const file = "dynamodb_local_latest." + (windows ? "zip" : "tar.gz");
  const url = "https://d1ni2b6xgvw0s0.cloudfront.net/v3.x/" + file;
  for (const suffix of ["", ".sha256"])
    run("curl", ["-fsSL", url + suffix, "-o", file + suffix]);
  const digest = createHash("sha256")
    .update(readFileSync(cwd + "/" + file))
    .digest("hex");
  if (
    digest !== readFileSync(cwd + "/" + file + ".sha256", "utf8").split(/\s/)[0]
  )
    throw Error("Checksum mismatch");
  run("tar", ["-xf", file]);
}
run("java", [
  "-Djava.library.path=./DynamoDBLocal_lib",
  "-jar",
  "DynamoDBLocal.jar",
  "-sharedDb",
  "-disableTelemetry",
  "-cors",
  "http://127.0.0.1:5173",
]);
