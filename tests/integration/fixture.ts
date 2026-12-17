/**
 * Deliberately bypasses the read projection for verification. The only writes
 * outside the application provision users, revoke a membership and prepare
 * alternate test data. Each case owns a unique disposable local DynamoDB table.
 */
import { randomUUID } from "node:crypto";
import { DynamoDBClient, DeleteTableCommand } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  PutCommand,
  QueryCommand,
} from "@aws-sdk/lib-dynamodb";
import { expect, afterEach, beforeEach } from "vitest";
import type { Board, Need, Mission, Result } from "../../packages/contracts";

const endpoint = "http://127.0.0.1:8000";
const client = new DynamoDBClient({
  endpoint,
  region: "ap-south-1",
  credentials: { accessKeyId: "local", secretAccessKey: "local" },
});
const db = DynamoDBDocumentClient.from(client);
let table: string;
const PK = "ORG#demo";
type Row = Record<string, any>;
type Api = typeof import("../../services/api/index");
export let handle: Api["handle"];
export let sweep: (typeof import("../../services/maintenance/index"))["sweep"];
export type Hooks = {
  clock?: () => number;
  beforeCommit?: () => Promise<void>;
};
export const iso = (time: number = Date.now()) => new Date(time).toISOString();

export function isolatedDrive() {
  beforeEach(async () => {
    table = "WarmRelayTest" + randomUUID();
    Object.assign(process.env, {
      TABLE_NAME: table,
      ORG_ID: "demo",
      DYNAMODB_ENDPOINT: endpoint,
      RESERVATION_MINUTES: "15",
    });
    const { seed } = await import("../../scripts/data");
    handle = (await import("../../services/api/index")).handle;
    sweep = (await import("../../services/maintenance/index")).sweep;
    await seed();
  }, 30000);
  afterEach(async () => {
    try {
      verify(await rows());
    } finally {
      await client.send(new DeleteTableCommand({ TableName: table }));
    }
  }, 15000);
}
export async function rows(pk = PK): Promise<Row[]> {
  const found: Row[] = [];
  let cursor: Row | undefined;
  do {
    const page = await db.send(
      new QueryCommand({
        TableName: table,
        KeyConditionExpression: "PK = :pk",
        ExpressionAttributeValues: { ":pk": pk },
        ConsistentRead: true,
        ExclusiveStartKey: cursor,
      }),
    );
    found.push(...(page.Items ?? []));
    cursor = page.LastEvaluatedKey;
  } while (cursor);
  return found;
}
export async function put(item: Row) {
  await db.send(new PutCommand({ TableName: table, Item: item }));
}
export function byPrefix(all: Row[], prefix: string) {
  return all.filter((r) => r.SK.startsWith(prefix + "#"));
}
export function row(all: Row[], key: string) {
  const out = all.find((r) => r.SK === key);
  if (!out) throw Error("missing " + key);
  return out;
}
export async function addVolunteers(n: number) {
  const template = row(await rows(), "MEMBER#volA");
  const subjects = Array.from({ length: n }, (_, i) => "v" + i);
  await Promise.all(
    subjects.map((subject) =>
      put({
        ...template,
        SK: "MEMBER#" + subject,
        id: subject,
        subject,
        name: subject,
      }),
    ),
  );
  return subjects;
}
const count = (rs: Row[], states: string[]) =>
  rs
    .filter((r) => states.includes(r.state))
    .reduce((a, r) => a + r.quantity, 0);
const held = ["RESERVED"],
  moving = ["IN_TRANSIT", "DELIVERY_REPORTED"];
/** Reconstruct physical commitments and live slots from individual persisted
 * assignments, without calling the application's reconciliation code. */
export function verify(all: Row[]) {
  const missions = byPrefix(all, "MISSION");
  const members = byPrefix(all, "MEMBER");
  for (const m of missions) {
    expect(m.quantity).toBeGreaterThan(0);
    expect(Number.isSafeInteger(m.quantity)).toBe(true);
    row(all, "LOT#" + m.lotId);
    row(all, "NEED#" + m.currentNeedId);
    row(all, "MEMBER#" + m.volunteerSubject);
  }
  for (const m of members) {
    const active = missions.filter(
      (r) =>
        r.volunteerSubject === m.subject &&
        [...held, ...moving].includes(r.state),
    );
    expect(active.map((r) => r.id)).toEqual(
      m.activeMissionId === undefined ? [] : [m.activeMissionId],
    );
    if (!active.length) expect(m).not.toHaveProperty("activeMissionId");
  }
  for (const l of byPrefix(all, "LOT")) {
    const linked = missions.filter((m) => m.lotId === l.id);
    const buckets = [
      l.availableQty,
      l.reservedQty,
      l.inTransitQty,
      l.deliveredQty,
      l.writtenOffQty,
    ];
    expect(
      [...buckets, l.receivedQty].every(
        (n) => Number.isSafeInteger(n) && n >= 0,
      ),
    ).toBe(true);
    expect(buckets.reduce((a, n) => a + n, 0)).toBe(l.receivedQty);
    expect(l.reservedQty).toBe(count(linked, held));
    expect(l.inTransitQty).toBe(count(linked, moving));
    expect(l.deliveredQty).toBe(count(linked, ["DELIVERED"]));
  }
  for (const n of byPrefix(all, "NEED")) {
    const linked = missions.filter((m) => m.currentNeedId === n.id);
    expect(
      [n.targetQty, n.reservedQty, n.inTransitQty, n.fulfilledQty].every(
        (x) => Number.isSafeInteger(x) && x >= 0,
      ),
    ).toBe(true);
    expect(
      n.openBalance + n.reservedQty + n.inTransitQty + n.fulfilledQty,
    ).toBe(n.targetQty);
    expect(n.reservedQty).toBe(count(linked, held));
    expect(n.inTransitQty).toBe(count(linked, moving));
    expect(n.fulfilledQty).toBe(count(linked, ["DELIVERED"]));
  }
}
export async function snapshot(delta: number, baseline: Row[]) {
  const all = await rows();
  verify(all);
  for (const kind of ["EVENT", "IDEMPOTENCY"]) {
    const original = byPrefix(baseline, kind);
    expect(byPrefix(all, kind).length - original.length, kind + " change").toBe(
      delta,
    );
    expect(byPrefix(all, kind)).toEqual(expect.arrayContaining(original));
  }
  return all;
}
export function request(
  subject: string | undefined,
  path: string,
  body?: unknown,
  key: string | undefined = randomUUID(),
  hooks?: Hooks,
) {
  return handle(
    {
      method:
        body === undefined
          ? "GET"
          : path.startsWith("/needs/")
            ? "PATCH"
            : "POST",
      path: "/api/v1" + path,
      subject,
      body,
      key,
    },
    hooks,
  );
}
type Response = Awaited<ReturnType<Api["handle"]>>;
export function ok(r: Response) {
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return r.body as Result;
}
export async function board(subject = "coord") {
  const r = await request(subject, "/board");
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return r.body as Board;
}
export async function denied(
  subject: string | undefined,
  path: string,
  body?: unknown,
  code?: string,
  key?: string,
  hooks?: Hooks,
) {
  const before = await rows();
  const r = await request(subject, path, body, key, hooks);
  expect(
    [400, 401, 403, 404, 409, 422],
    path + " " + JSON.stringify(r.body),
  ).toContain(r.status);
  expect(r.body).toMatchObject({
    code: code ?? expect.any(String),
    detail: expect.any(String),
    requestId: expect.any(String),
  });
  expect(await rows(), path + " unexpectedly changed persisted data").toEqual(
    before,
  );
  return r;
}
export function claim(
  quantity = 12,
  lotId = "L1",
  needId = "A",
  requirementsRevision = 1,
) {
  return { quantity, lotId, needId, requirementsRevision };
}
export async function mission(id: string): Promise<Mission> {
  return row(await rows(), "MISSION#" + id) as Mission;
}
export async function reserve(
  subject = "volA",
  payload = claim(),
  key?: string,
) {
  const { id } = ok(await request(subject, "/missions", payload, key));
  return mission(id);
}
export const path = (m: Mission, action: string) =>
  "/missions/" + m.id + "/" + action;
export const pickupBody = (m: Mission) => ({
  version: m.version,
  requirementsRevision: m.acknowledgedRequirementsRevision,
});
export const receipt = (m: Mission) => ({
  version: m.version,
  confirmed: true,
});
export const back = (m: Mission) => ({
  ...receipt(m),
  reason: "Counted in full at the original hub",
});
export const report = (m: Mission) => ({
  version: m.version,
  needId: m.currentNeedId,
  reportedAt: iso(),
});
export async function collect(subject = "volA", payload = claim()) {
  const m = await reserve(subject, payload);
  ok(await request(subject, path(m, "pickup"), pickupBody(m)));
  return mission(m.id);
}
export async function propose(m: Mission, needId = "B") {
  const n = row(await rows(), "NEED#" + needId);
  ok(
    await request("coord", path(m, "reroute-proposals"), {
      version: m.version,
      needId,
      requirementsRevision: n.requirementsRevision,
      reason: "Receiving site requested a change",
    }),
  );
  return mission(m.id);
}
export const acceptance = (m: Mission) => ({
  version: m.version,
  proposalId: m.proposal!.id,
});
export async function accept(m: Mission) {
  ok(await request("volA", path(m, "reroute-acceptances"), acceptance(m)));
  return mission(m.id);
}
export function amendment(
  n: Need,
  targetQty: number,
  status: Need["status"] = "OPEN",
) {
  const { version, start, end, urgency, validUntil, instructions } = n;
  return {
    version,
    start,
    end,
    urgency,
    validUntil,
    instructions,
    targetQty,
    status,
    reason: "Reconfirmed by site",
  };
}
export async function amend(
  targetQty: number,
  status: Need["status"] = "OPEN",
  need = "A",
) {
  const n = row(await rows(), "NEED#" + need) as Need;
  ok(
    await request(
      "site" + need,
      "/needs/" + need,
      amendment(n, targetQty, status),
    ),
  );
  return row(await rows(), "NEED#" + need) as Need;
}
