import { randomUUID } from "node:crypto";
import { writeFileSync, mkdirSync } from "node:fs";
Object.assign(process.env, {
  ORG_ID: "demo",
  DYNAMODB_ENDPOINT: "http://127.0.0.1:8000",
  TABLE_NAME: "WarmRelayTestUI" + randomUUID(),
});
const { seed } = await import("../../scripts/data");
await seed();
mkdirSync(".local", { recursive: true });
writeFileSync(".local/e2e-table", process.env.TABLE_NAME!);
await import("../../services/api/local");
