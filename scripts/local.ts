// This entry is used only by the loopback development scripts.
if (process.env.AWS_LAMBDA_FUNCTION_NAME)
  throw Error("Local tools cannot run in Lambda");
// A separate origin keeps old snapshots, pending commands and service workers
// bound to their original drive. A port always refers to the same local table.
const [action, ...args] = process.argv.slice(2);
if (action !== "serve" && args.shift() !== "--demo")
  throw Error("Explicit --demo required");
if (
  action === "reset" &&
  (args.length !== 1 || args.shift() !== "--confirm-empty")
)
  throw Error(
    "Expected reset --demo --confirm-empty for the original local demo only",
  );
let name = "WarmRelay-demo";
if (args.length) {
  const [flag, port] = args;
  if (
    flag !== "--practice" ||
    !/^51(?:7[5-9]|[89]\d)$/.test(port ?? "") ||
    args.length !== 2 ||
    !["seed", "serve", "reconcile"].includes(action)
  )
    throw Error("Use seed, serve or reconcile with --practice 5175–5199");
  name += "-practice-" + port;
}
Object.assign(process.env, {
  TABLE_NAME: name,
  ORG_ID: "demo",
  DYNAMODB_ENDPOINT: "http://127.0.0.1:8000",
});
if (action === "serve") await import("../services/api/local.ts");
else {
  const { seed, reset, reconcile } = await import("./data.ts");
  if (action === "seed") console.log(await seed());
  else if (action === "reset") console.log(await reset());
  else if (action === "reconcile") {
    const report = await reconcile();
    console.log(report);
    if (report.discrepancies.length) process.exitCode = 1;
  } else
    throw Error(
      "Expected seed --demo, reset --demo --confirm-empty or reconcile --demo",
    );
}
export {};
