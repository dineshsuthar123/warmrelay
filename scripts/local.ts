// This entry is used only by the loopback development scripts.
if (process.env.AWS_LAMBDA_FUNCTION_NAME)
  throw Error("Local tools cannot run in Lambda");
Object.assign(process.env, {
  TABLE_NAME: "WarmRelay-demo",
  ORG_ID: "demo",
  DYNAMODB_ENDPOINT: "http://127.0.0.1:8000",
});
if (process.argv[2] === "serve") await import("../services/api/local.ts");
else {
  const { seed, reset, reconcile } = await import("./data.ts");
  const [, , action, mode, confirmation] = process.argv;
  if (mode !== "--demo") throw Error("Explicit --demo required");
  if (action === "seed") console.log(await seed());
  else if (action === "reset" && confirmation === "--confirm-empty")
    console.log(await reset());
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
