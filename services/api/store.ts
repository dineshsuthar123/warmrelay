import { isDeepStrictEqual } from "node:util";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  QueryCommand,
  TransactGetCommand,
  TransactWriteCommand,
  type TransactWriteCommandInput,
} from "@aws-sdk/lib-dynamodb";
import type {
  Activity,
  Session,
  Result,
  Location,
  Lot,
  Need,
  Mission,
  Incident,
} from "../../packages/contracts/index";
import { Problem } from "../../packages/domain/index";

export type Member = Session & {
  active: boolean;
  version: number;
  capacity?: number;
};
export type Assignment = Mission & {
  volunteerSubject: string;
  previousNeedIds?: string[];
  pickupVersion?: number;
  confirmationEventId?: string;
  proposal?: Mission["proposal"] & { proposedBy: string; quantity: number };
};
export type IncidentRow = Pick<
  Incident,
  | "id"
  | "missionId"
  | "version"
  | "at"
  | "actor"
  | "command"
  | "quantity"
  | "reason"
  | "actualQty"
  | "reportedAt"
  | "status"
  | "review"
> & {
  actorSubject: string;
  lotId: string;
  needId: string;
  originalNeedId: string;
  reportedNeedId?: string;
  missionVersion?: number;
  reportVersion?: number;
  from: Mission["state"];
};
export type AuditRow = Activity & {
  locationId?: string;
  needId?: string;
  siteId?: string;
  actorSubject?: string;
  quantity?: number;
  lotId?: string;
  version?: number;
  state?: Mission["state"];
  incidentId?: string;
  missionVersion?: number;
};
export type Operation = {
  hash: string;
  result: Result;
  role: Session["role"] | "worker";
  siteId?: string;
  committedAt: string;
  retainUntil: string;
};
type Config = {
  name: string;
  status: string;
  demo: boolean;
  version: number;
  generation: string;
};
export type Records = {
  MEMBER: Member;
  LOT: Lot;
  LOCATION: Location;
  MISSION: Assignment;
  NEED: Need;
  EVENT: AuditRow;
  IDEMPOTENCY: Operation;
  CONFIG: Config;
  INCIDENT: IncidentRow;
};
type Kind = keyof Records;
type Entry = Record<string, any>;
type Action = NonNullable<TransactWriteCommandInput["TransactItems"]>[number];
export type Options = {
  clock?: () => number;
  beforeCommit?: () => Promise<void>;
};

let client: DynamoDBDocumentClient;
let previousEndpoint: string | undefined;
export function db() {
  const endpoint = process.env.DYNAMODB_ENDPOINT;
  if (
    process.env.AWS_LAMBDA_FUNCTION_NAME &&
    (endpoint ||
      process.env.AWS_ENDPOINT_URL ||
      process.env.AWS_ENDPOINT_URL_DYNAMODB)
  )
    throw new Error("Endpoint overrides disabled for Lambda");
  if (!client || previousEndpoint !== endpoint) {
    if (
      endpoint &&
      !/^http:\/\/(127\.0\.0\.1|localhost):\d+\/?$/.test(endpoint)
    )
      throw new Error("Invalid local endpoint");
    previousEndpoint = endpoint;
    client = DynamoDBDocumentClient.from(
      new DynamoDBClient({
        maxAttempts: 2,
        ...(endpoint
          ? {
              endpoint,
              region: "ap-south-1",
              credentials: {
                accessKeyId: "warmrelay",
                secretAccessKey: "local",
              },
            }
          : {}),
      }),
      { marshallOptions: { removeUndefinedValues: true } },
    );
  }
  return client;
}
export function org() {
  const id = process.env.ORG_ID;
  if (!id || !/^[\w-]{1,80}$/.test(id))
    throw new Error("ORG_ID missing or invalid");
  return id;
}
export function table() {
  if (!process.env.TABLE_NAME) throw new Error("TABLE_NAME missing");
  return process.env.TABLE_NAME;
}
export const key = (SK: string) => ({ PK: "ORG#" + org(), SK });
export function item(SK: string, row: object) {
  return { ...row, ...key(SK), organizationId: org(), campaignId: "winter" };
}

// A legacy assignment has a confirmation timestamp but no event ID. Restrict
// the fallback query to this exact timestamp, across all its result pages.
export async function eventsAt(at: string) {
  return queryRows("EVENT", Infinity, "EVENT#" + at + "#");
}

export async function rows<K extends Kind>(kind: K, limit = 500) {
  return queryRows(kind, limit, kind + "#");
}

async function queryRows<K extends Kind>(
  kind: K,
  limit: number,
  prefix: string,
) {
  const result: Records[K][] = [];
  let cursor: Entry | undefined;
  do {
    const page = await db().send(
      new QueryCommand({
        TableName: table(),
        KeyConditionExpression: "PK = :org AND begins_with(SK, :kind)",
        ExpressionAttributeValues: { ":org": key("").PK, ":kind": prefix },
        ConsistentRead: true,
        // Read one extra row at the boundary. A LastEvaluatedKey alone
        // does not establish that another record exists.
        Limit: Math.min(100, limit + 1 - result.length),
        ExclusiveStartKey: cursor,
        ScanIndexForward: kind !== "EVENT",
      }),
    );
    for (const { PK, SK, organizationId, campaignId, ...row } of page.Items ??
      []) {
      if (
        organizationId !== org() ||
        campaignId !== "winter" ||
        (kind === "EVENT" && SK !== "EVENT#" + row.at + "#" + row.id)
      )
        throw new Problem(
          503,
          "INVALID_RECORD",
          "Unable to verify drive records. Ask an administrator to investigate.",
        );
      result.push(row as Records[K]);
    }
    cursor = page.LastEvaluatedKey;
    // Never silently understate totals. Activity alone may be clipped to recent events.
    if (result.length > limit) {
      if (kind === "EVENT") return result.slice(0, limit);
      throw new Problem(
        503,
        "WORKSPACE_LIMIT",
        "The drive exceeds 500 records in a workspace category. Contact the administrator to review capacity before continuing. Preserve all records.",
      );
    }
  } while (cursor);
  return result;
}

export class ReadConflict extends Error {}

// Commands discover keys in stages. Re-read the union atomically before using
// new dependencies: an older mission paired with a newly released slot could
// otherwise cause a false business rejection before commit checks even run.
export class Transaction {
  private read = new Map<string, Entry | undefined>();
  private writes = new Map<string, Entry>();
  async load(...keys: string[]) {
    const missing = [...new Set(keys)].filter((k) => !this.read.has(k));
    if (!missing.length) return;
    const combined = [...this.read.keys(), ...missing];
    const data = await db().send(
      new TransactGetCommand({
        TransactItems: combined.map((k) => ({
          Get: { TableName: table(), Key: key(k) },
        })),
      }),
    );
    combined.forEach((k, i) => {
      const snapshot = data.Responses?.[i].Item;
      if (this.read.has(k) && !isDeepStrictEqual(this.read.get(k), snapshot))
        throw new ReadConflict();
      this.read.set(k, snapshot);
    });
  }
  get<K extends Kind>(kind: K, id: string): Records[K] | undefined {
    const k = kind + "#" + id;
    if (!this.read.has(k)) throw new Error("Unloaded key");
    const row = this.read.get(k);
    if (row && (row.organizationId !== org() || row.campaignId !== "winter"))
      throw new Problem(404, "NOT_FOUND", "Record not found.");
    return row && (structuredClone(row) as Records[K]);
  }
  must<K extends Kind>(kind: K, id: string): Records[K] {
    const row = this.get(kind, id);
    if (!row) throw new Problem(404, "NOT_FOUND", "Record not found.");
    return row;
  }
  put<K extends Kind>(kind: K, id: string, row: Records[K]) {
    const k = kind + "#" + id;
    if (this.writes.has(k)) throw new Error("Duplicate write");
    this.writes.set(k, row);
  }
  async commit(now: string) {
    const actions: Action[] = [];
    const TableName = table();
    for (const k of new Set([...this.read.keys(), ...this.writes.keys()])) {
      const before = this.read.get(k),
        next = this.writes.get(k);
      if (!before) {
        if (next)
          actions.push({
            Put: {
              TableName,
              Item: item(k, next),
              ConditionExpression: "attribute_not_exists(SK)",
            },
          });
        continue;
      }
      const fields = ["version", "organizationId", "campaignId"];
      if (k.startsWith("MISSION#"))
        fields.push(
          "id",
          "state",
          "currentNeedId",
          "volunteerSubject",
          "reservationExpiresAt",
          "pickupVersion",
          "quantity",
          "lotId",
          "receiptConfirmedAt",
          "returnConfirmedAt",
          "confirmationEventId",
          "confirmedBy",
        );
      if (k.startsWith("INCIDENT#"))
        fields.push(
          "id",
          "status",
          "missionId",
          "quantity",
          "lotId",
          "reason",
          "reportedNeedId",
          "actualQty",
          "reportedAt",
          "at",
          "actor",
          "actorSubject",
          "command",
          "needId",
          "missionVersion",
        );
      if (k.startsWith("EVENT#"))
        fields.push(
          "id",
          "at",
          "actor",
          "actorSubject",
          "command",
          "missionId",
          "state",
          "quantity",
          "lotId",
          "needId",
        );
      if (k.startsWith("MEMBER#"))
        fields.push(
          "active",
          "activeMissionId",
          "role",
          "siteIds",
          "capacity",
          "subject",
          "name",
        );
      if (k.startsWith("LOT#"))
        fields.push("availableQty", "reservedQty", "inTransitQty");
      if (k.startsWith("NEED#"))
        fields.push(
          "openBalance",
          "status",
          "requirementsRevision",
          "inTransitQty",
          "reservedQty",
        );
      if (k.startsWith("CONFIG#")) fields.push("status", "generation");
      const names: Record<string, string> = {},
        values: Entry = {};
      const conditions = fields.map((f, i) => {
        names["#f" + i] = f;
        if (before[f] === undefined) return "attribute_not_exists(#f" + i + ")";
        values[":v" + i] = before[f];
        return "#f" + i + " = :v" + i;
      });
      const guard = {
        TableName,
        ConditionExpression: conditions.join(" AND "),
        ExpressionAttributeNames: names,
        ExpressionAttributeValues: values,
      };
      if (next)
        actions.push({
          Put: {
            ...guard,
            Item: item(k, {
              ...next,
              updatedAt: now,
              version: before.version + 1,
            }),
          },
        });
      else actions.push({ ConditionCheck: { ...guard, Key: key(k) } });
    }
    await db().send(new TransactWriteCommand({ TransactItems: actions }));
  }
}
